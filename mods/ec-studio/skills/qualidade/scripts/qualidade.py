#!/usr/bin/env python3
"""Testes do projeto para a aba Testes do ec-studio (change testing-tab).

Três subcomandos, sempre com --raiz <raiz do projeto>:

  detectar [--gravar]   o config que a detecção do runner produz; com --gravar,
                        e sem qualidade/config.json, grava o config e o
                        qualidade/.gitignore e devolve o hash do config gravado.
  rodar --tipo T [--alvo A] [--hash H]
                        roda os testes (T: todos, arquivo, falhados, cobertura),
                        lê o resultado, grava qualidade/execucoes/<carimbo>.json
                        e imprime a execução.
  painel --json         o que as sub-abas Execução, Cobertura, Lentos e Specs
                        desenham.

Tudo sai em JSON no stdout. Um erro que a aba mostra sai como {"erro": "..."}
com código 0; um código diferente de 0 é um defeito do script.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import signal
import subprocess
import sys
import time
import unicodedata
import xml.etree.ElementTree as ET
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

PASTA = "qualidade"
MAX_EXECUCOES = 30
MAX_MENSAGEM = 4000
MAX_LINHAS_SAIDA = 40
MAX_LENTOS = 10
JANELA_INSTAVEIS = 10
# O limite de uma execução; os testes do script o baixam por esta variável.
# 585 s e não 600: o $.process.run do mod espera no máximo 10 minutos, e o
# script precisa encerrar o runner (SIGTERM, 5 s, SIGKILL) e gravar antes disso.
LIMITE_S = float(os.environ.get("QUALIDADE_LIMITE_S", "585"))
ESPERA_TERM_S = float(os.environ.get("QUALIDADE_ESPERA_TERM_S", "5"))

FORMATOS = {"junit", "jest-json", "go-json", "bun-texto", "cargo-texto"}
FORMATOS_COBERTURA = {"clover", "json-summary", "pytest-cov", "go-cover", "lcov"}
TIPOS = ("todos", "arquivo", "falhados", "cobertura")
COMPLETAS = {"todos", "cobertura"}

# Onde {res} e {cov} gravam, por formato, dentro de qualidade/tmp/.
RESULTADO_DE = {"junit": "resultado.xml", "jest-json": "resultado.json"}
COBERTURA_DE = {"clover": "cobertura.xml", "pytest-cov": "cobertura.json", "go-cover": "cobertura.out", "lcov": "cobertura.lcov", "json-summary": "cov"}

# Os runners que a detecção conhece (design D2).
RUNNERS: dict[str, dict[str, Any]] = {
    "claude-plugin": {
        "formato": "bun-texto",
        "comando": ["claude", "plugin", "test"],
        "args_resultado": [],
        "comando_cobertura": None,
        "args_cobertura": [],
        "formato_cobertura": None,
    },
    "pest": {
        "formato": "junit",
        "comando": ["vendor/bin/pest"],
        "args_resultado": ["--log-junit", "{res}"],
        "comando_cobertura": ["vendor/bin/pest"],
        "args_cobertura": ["--coverage-clover", "{cov}"],
        "formato_cobertura": "clover",
    },
    "phpunit": {
        "formato": "junit",
        "comando": ["vendor/bin/phpunit"],
        "args_resultado": ["--log-junit", "{res}"],
        "comando_cobertura": ["vendor/bin/phpunit"],
        "args_cobertura": ["--coverage-clover", "{cov}"],
        "formato_cobertura": "clover",
    },
    "vitest": {
        "formato": "junit",
        "comando": ["npx", "vitest", "run"],
        "args_resultado": ["--reporter=junit", "--outputFile={res}"],
        "comando_cobertura": ["npx", "vitest", "run"],
        "args_cobertura": ["--coverage.enabled", "--coverage.reporter=json-summary", "--coverage.reportsDirectory={cov}"],
        "formato_cobertura": "json-summary",
    },
    "jest": {
        "formato": "jest-json",
        "comando": ["npx", "jest"],
        "args_resultado": ["--json", "--outputFile={res}"],
        "comando_cobertura": ["npx", "jest"],
        "args_cobertura": ["--coverage", "--coverageReporters=json-summary", "--coverageDirectory={cov}"],
        "formato_cobertura": "json-summary",
    },
    "pytest": {
        "formato": "junit",
        "comando": ["python", "-m", "pytest"],
        "args_resultado": ["--junitxml={res}"],
        "comando_cobertura": ["python", "-m", "pytest"],
        "args_cobertura": ["--cov", "--cov-report=json:{cov}"],
        "formato_cobertura": "pytest-cov",
    },
    "go": {
        "formato": "go-json",
        "comando": ["go", "test", "./..."],
        "args_resultado": ["-json"],
        "comando_cobertura": ["go", "test", "./..."],
        "args_cobertura": ["-coverprofile={cov}"],
        "formato_cobertura": "go-cover",
    },
    "cargo": {
        "formato": "cargo-texto",
        "comando": ["cargo", "test", "--workspace", "--no-fail-fast"],
        "args_resultado": ["--message-format=json-render-diagnostics"],
        # `cargo llvm-cov test`, e não `cargo llvm-cov`: só o primeiro aceita --message-format.
        "comando_cobertura": ["cargo", "llvm-cov", "test", "--workspace", "--ignore-run-fail"],
        "args_cobertura": ["--lcov", "--output-path={cov}"],
        "formato_cobertura": "lcov",
    },
}

# O texto de cada runner quando falta a ferramenta de cobertura (design D3).
DICAS_COBERTURA: list[tuple[set[str], re.Pattern[str], str]] = [
    ({"pest", "phpunit"}, re.compile(r"No code coverage driver"), "cobertura indisponível: instale xdebug ou pcov"),
    ({"vitest"}, re.compile(r"@vitest/coverage-(v8|istanbul)"), "cobertura indisponível: instale @vitest/coverage-v8"),
    ({"pytest"}, re.compile(r"unrecognized arguments: --cov"), "cobertura indisponível: instale pytest-cov"),
    ({"cargo"}, re.compile(r"no such command: `llvm-cov`"), "cobertura indisponível: instale cargo-llvm-cov"),
    ({"cargo"}, re.compile(r"failed to find llvm-tools"), "cobertura indisponível: rode rustup component add llvm-tools"),
]
SEM_COBERTURA = "o comando não gravou a cobertura"
PLUGIN_SEM_COBERTURA = "cobertura indisponível: o claude plugin test não mede cobertura"
CONFIG_SEM_COBERTURA = "o config não tem comando_cobertura"
SO_TUDO = "o claude plugin test roda a suíte inteira"
CARGO_JUNTO = "o cargo não separa esses testes: rodaram outros junto"
# As falhas que não são de um teste (change cargo-test-runner, D3).
ALVO_SEM_RESULTADO = "(o alvo terminou sem resultado)"
CARGO_COM_ERRO = "(o cargo saiu com erro)"
SINTETICAS = {ALVO_SEM_RESULTADO, CARGO_COM_ERRO}


# ── Caminhos e utilidades ────────────────────────────────────────────────────


def pasta(raiz: Path) -> Path:
    return raiz / PASTA


def tmp_de(raiz: Path) -> Path:
    return pasta(raiz) / "tmp"


def execucoes_de(raiz: Path) -> Path:
    return pasta(raiz) / "execucoes"


def config_de(raiz: Path) -> Path:
    return pasta(raiz) / "config.json"


def hash_de(conteudo: bytes) -> str:
    return hashlib.sha256(conteudo).hexdigest()


def relativo(caminho: str, raiz: Path) -> str:
    """Um caminho absoluto dentro da raiz vira relativo; os outros ficam como vieram."""
    if caminho == "":
        return caminho
    p = Path(caminho)
    if p.is_absolute():
        try:
            return p.resolve().relative_to(raiz.resolve()).as_posix()
        except ValueError:
            try:
                return p.relative_to(raiz).as_posix()
            except ValueError:
                return caminho
    return caminho[2:] if caminho.startswith("./") else caminho


def cortar(texto: str, limite: int = MAX_MENSAGEM) -> str:
    return texto if len(texto) <= limite else texto[: limite - 1] + "…"


def inicio(saida: str) -> str:
    return "\n".join(saida.splitlines()[:MAX_LINHAS_SAIDA])


def normalizar(texto: str) -> str:
    """NFC, casefold e espaços colapsados: a comparação de cenário com teste (design D5)."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", texto).casefold()).strip()


def gravar_atomico(destino: Path, texto: str, tmp: Path) -> None:
    tmp.mkdir(parents=True, exist_ok=True)
    parte = tmp / f"{destino.name}.part"
    parte.write_text(texto, encoding="utf-8")
    destino.parent.mkdir(parents=True, exist_ok=True)
    os.replace(parte, destino)


def garantir_gitignore(raiz: Path) -> None:
    alvo = pasta(raiz) / ".gitignore"
    if not alvo.exists():
        pasta(raiz).mkdir(parents=True, exist_ok=True)
        alvo.write_text("tmp/\n", encoding="utf-8")


def emitir(dado: Any) -> None:
    sys.stdout.write(json.dumps(dado, ensure_ascii=False))
    sys.stdout.write("\n")


# ── Detecção ─────────────────────────────────────────────────────────────────


def _texto(arquivo: Path) -> str:
    try:
        return arquivo.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _tem_pacote(raiz: Path, nome: str) -> bool:
    try:
        dados = json.loads(_texto(raiz / "package.json") or "{}")
    except json.JSONDecodeError:
        return False
    for chave in ("dependencies", "devDependencies"):
        if isinstance(dados.get(chave), dict) and nome in dados[chave]:
            return True
    scripts = dados.get("scripts")
    return isinstance(scripts, dict) and any(re.search(rf"\b{nome}\b", str(v)) for v in scripts.values())


def _usa_pytest(raiz: Path) -> bool:
    if (raiz / "pytest.ini").exists():
        return True
    if "pytest" in _texto(raiz / "pyproject.toml"):
        return True
    return any("pytest" in _texto(r) for r in raiz.glob("requirements*.txt"))


def detectar_runner(raiz: Path) -> str | None:
    """A ordem da spec "Detecção do runner"."""
    if (raiz / ".claude-plugin" / "plugin.json").exists():
        return "claude-plugin"
    if (raiz / "vendor" / "bin" / "pest").exists():
        return "pest"
    if (raiz / "vendor" / "bin" / "phpunit").exists():
        return "phpunit"
    if _tem_pacote(raiz, "vitest"):
        return "vitest"
    if _tem_pacote(raiz, "jest"):
        return "jest"
    if _usa_pytest(raiz):
        return "pytest"
    if (raiz / "go.mod").exists():
        return "go"
    if (raiz / "Cargo.toml").exists():
        return "cargo"
    return None


def config_do_runner(runner: str) -> dict[str, Any]:
    base = RUNNERS[runner]
    return {"runner": runner, **json.loads(json.dumps(base))}


def cmd_detectar(raiz: Path, gravar: bool) -> dict[str, Any]:
    runner = detectar_runner(raiz)
    config = None if runner is None else config_do_runner(runner)
    gravado = False
    hash_ = None
    if gravar and config is not None and not config_de(raiz).exists():
        texto = json.dumps(config, ensure_ascii=False, indent=2) + "\n"
        pasta(raiz).mkdir(parents=True, exist_ok=True)
        garantir_gitignore(raiz)
        gravar_atomico(config_de(raiz), texto, tmp_de(raiz))
        gravado = True
        hash_ = hash_de(config_de(raiz).read_bytes())
    return {"runner": runner, "config": config, "gravado": gravado, "hash": hash_}


# ── Config ───────────────────────────────────────────────────────────────────


class ErroConfig(Exception):
    pass


def ler_config(raiz: Path) -> tuple[dict[str, Any], bytes]:
    """O config e os bytes lidos (o hash é deles: lido uma vez só, design D10)."""
    caminho = config_de(raiz)
    try:
        conteudo = caminho.read_bytes()
    except FileNotFoundError as erro:
        raise ErroConfig("sem config") from erro
    try:
        config = json.loads(conteudo.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as erro:
        raise ErroConfig(f"qualidade/config.json inválido: {str(erro).splitlines()[0]}") from erro
    if not isinstance(config, dict):
        raise ErroConfig("qualidade/config.json inválido: não é um objeto")
    if not _argv(config.get("comando")):
        raise ErroConfig("qualidade/config.json inválido: falta comando (uma lista de textos)")
    if config.get("formato") not in FORMATOS:
        raise ErroConfig(f"qualidade/config.json inválido: formato deve ser um de {', '.join(sorted(FORMATOS))}")
    for chave in ("args_resultado", "args_cobertura"):
        if config.get(chave) is not None and not _argv(config.get(chave), vazio=True):
            raise ErroConfig(f"qualidade/config.json inválido: {chave} deve ser uma lista de textos")
    if config.get("comando_cobertura") is not None and not _argv(config.get("comando_cobertura")):
        raise ErroConfig("qualidade/config.json inválido: comando_cobertura deve ser uma lista de textos")
    if config.get("comando_cobertura") is not None and config.get("formato_cobertura") not in FORMATOS_COBERTURA:
        raise ErroConfig(
            f"qualidade/config.json inválido: formato_cobertura deve ser um de {', '.join(sorted(FORMATOS_COBERTURA))}"
        )
    return config, conteudo


def _argv(valor: Any, vazio: bool = False) -> bool:
    return isinstance(valor, list) and (vazio or len(valor) > 0) and all(isinstance(v, str) for v in valor)


# ── Argv (design D2) ─────────────────────────────────────────────────────────


def caminho_res(config: dict[str, Any]) -> str:
    nome = RESULTADO_DE.get(config["formato"])
    return f"{PASTA}/tmp/{nome}" if nome else ""


def caminho_cov(config: dict[str, Any]) -> str:
    nome = COBERTURA_DE.get(config.get("formato_cobertura") or "", "")
    return f"{PASTA}/tmp/{nome}" if nome else ""


def _trocar(args: list[str], config: dict[str, Any]) -> list[str]:
    res, cov = caminho_res(config), caminho_cov(config)
    return [a.replace("{res}", res).replace("{cov}", cov) for a in args]


def filtro_falhados(runner: str, testes: list[dict[str, Any]]) -> list[str]:
    """O filtro de x: cada nome literal, sem shell (design D2)."""
    ids = list(dict.fromkeys(t.get("id") or t["nome"] for t in testes))
    if runner in ("pest", "phpunit"):
        return ["--filter=" + "|".join(re.escape(i) for i in ids)]
    if runner in ("vitest", "jest"):
        return ["-t", "|".join(re.escape(i) for i in ids)]
    if runner == "pytest":
        return ids
    if runner == "go":
        topo = list(dict.fromkeys(i.split("/")[0] for i in ids))
        return ["-run", "^(" + "|".join(re.escape(i) for i in topo) + ")$"]
    return []


# Os argumentos do cargo que escolhem pacote ou alvo; os do primeiro grupo levam um valor.
_CARGO_COM_VALOR = {"--exclude", "-p", "--package", "--bin", "--test", "--example", "--bench"}
_CARGO_SEM_VALOR = {"--workspace", "--all", "--lib", "--bins", "--tests", "--examples", "--benches", "--all-targets", "--doc"}


def _sem_selecao(args: list[str]) -> list[str]:
    """Os argumentos do cargo sem os que escolhem pacote ou alvo, nas formas `--x v` e `--x=v`."""
    ficam: list[str] = []
    pular = False
    for a in args:
        if pular:
            pular = False
        elif a in _CARGO_COM_VALOR:
            pular = True
        elif a not in _CARGO_SEM_VALOR and a.split("=")[0] not in _CARGO_COM_VALOR and not re.match(r"-p.", a):
            ficam.append(a)
    return ficam


def filtro_cargo(tipo: str, alvo: str | None, testes: list[dict[str, Any]]) -> tuple[list[str], list[str], bool] | None:
    """O que `a` e `x` põem no comando: (seletores, filtros, se rodam outros testes junto).

    None: não se sabe o pacote, e o comando roda sem mudança. `testes` são os do
    arquivo no histórico (`a`) ou os que falharam (`x`). Na dúvida roda a mais,
    nunca a menos (change cargo-test-runner, D5).
    """
    origens = [t.get("cargo") or {} for t in testes]
    if not origens or any(not o.get("pacote") for o in origens):
        return None
    pacotes = [a for p in dict.fromkeys(o["pacote"] for o in origens) for a in ("-p", p)]
    alvos = [a for s in dict.fromkeys(tuple(o["alvo"]) for o in origens) for a in s]
    if tipo == "arquivo":
        modulos = list(dict.fromkeys(o.get("modulo", "") for o in origens))
        filtros = [] if "" in modulos else [f"{m}::" for m in modulos]
        if not any(o["alvo"] in (["--lib"], ["--doc"]) for o in origens):
            return pacotes + alvos, filtros, False
        # Num arquivo de lib entram sempre os doctests, que o --lib deixaria de fora.
        if not filtros or not alvo or re.search(r"\s", alvo):
            return pacotes, [], True
        return pacotes, [*filtros, alvo], False
    doctests = [t for t, o in zip(testes, origens) if o["alvo"] == ["--doc"]]
    nomes = list(dict.fromkeys(t["id"] for t, o in zip(testes, origens) if o["alvo"] != ["--doc"]))
    # O rustdoc corta o filtro nos espaços: um doctest só se acha pelo arquivo.
    arquivos = list(dict.fromkeys(t["arquivo"] for t in doctests))
    if any(t["nome"] in SINTETICAS for t in testes) or any(re.search(r"\s", a) for a in arquivos):
        return pacotes, [], True
    if not doctests:
        return pacotes + alvos, ["--exact", *nomes], False
    if not nomes:
        return [*pacotes, "--doc"], arquivos, True
    return pacotes, [*nomes, *arquivos], True


def _argv_cargo(config: dict[str, Any], tipo: str, alvo: str | None, testes: list[dict[str, Any]]) -> list[str]:
    """O que vem depois do primeiro `--` é do binário de teste: os argumentos do cargo entram antes dele."""
    comando = list(config["comando_cobertura"] if tipo == "cobertura" else config["comando"])
    corte = comando.index("--") if "--" in comando else len(comando)
    do_cargo, do_binario = comando[:corte], comando[corte + 1 :]
    filtro = filtro_cargo(tipo, alvo, testes) if tipo in ("arquivo", "falhados") else None
    if filtro is not None:
        do_cargo = _sem_selecao(do_cargo) + filtro[0]
        do_binario += [f for f in filtro[1] if f != "--exact" or f not in do_binario]
    do_cargo += list(config.get("args_resultado") or [])
    if tipo == "cobertura":
        do_cargo += list(config.get("args_cobertura") or [])
    return _trocar(do_cargo + (["--", *do_binario] if do_binario else []), config)


def montar_argv(config: dict[str, Any], tipo: str, alvo: str | None, falhas: list[dict[str, Any]]) -> list[str]:
    """O argv da execução; no cargo, com `arquivo`, `falhas` são os testes do arquivo no histórico."""
    runner = config.get("runner", "")
    if runner == "cargo":
        return _argv_cargo(config, tipo, alvo, falhas)
    if tipo == "cobertura":
        argv = list(config["comando_cobertura"]) + list(config.get("args_resultado") or []) + list(config.get("args_cobertura") or [])
    else:
        argv = list(config["comando"]) + list(config.get("args_resultado") or [])
    argv = _trocar(argv, config)
    if runner == "claude-plugin":
        return argv
    if tipo == "arquivo" and alvo:
        if runner == "go":
            pacote = "./" + (alvo.rstrip("/") if alvo not in (".", "") else "")
            argv = [a for a in argv if a != "./..."] + [pacote.rstrip("/") or "."]
        else:
            argv.append(alvo)
    if tipo == "falhados":
        argv += filtro_falhados(runner, falhas)
    return argv


# ── Leitura dos resultados (design D4) ───────────────────────────────────────


def _teste(arquivo: str, nome: str, estado: str, ms: float | None, mensagem: str = "", id_: str | None = None) -> dict[str, Any]:
    return {
        "arquivo": arquivo,
        "nome": nome,
        "id": id_ if id_ is not None else nome,
        "estado": estado,
        "ms": None if ms is None else round(ms, 2),
        "mensagem": cortar(mensagem.strip()),
    }


def _arquivo_pytest(classname: str, raiz: Path) -> tuple[str, list[str]]:
    """`tests.test_calc.TestGrupo` → (`tests/test_calc.py`, [`TestGrupo`])."""
    partes = classname.split(".")
    for corte in range(len(partes), 0, -1):
        candidato = "/".join(partes[:corte]) + ".py"
        if (raiz / candidato).exists():
            return candidato, partes[corte:]
    return "/".join(partes) + ".py", []


def ler_junit(texto: str, raiz: Path, runner: str) -> list[dict[str, Any]]:
    raiz_xml = ET.fromstring(texto)
    testes: list[dict[str, Any]] = []

    def visitar(no: ET.Element, arquivo_herdado: str) -> None:
        arquivo_aqui = no.get("file") or arquivo_herdado
        for filho in no:
            if filho.tag == "testsuite":
                visitar(filho, arquivo_aqui)
            elif filho.tag == "testcase":
                testes.append(caso(filho, arquivo_aqui))

    def caso(no: ET.Element, arquivo_herdado: str) -> dict[str, Any]:
        nome = no.get("name", "")
        classname = no.get("classname", "")
        id_ = nome
        arquivo = (no.get("file") or "").split("::")[0]
        if arquivo == "":
            arquivo = arquivo_herdado
        if arquivo == "" and runner == "pytest" and classname != "":
            arquivo, classes = _arquivo_pytest(classname, raiz)
            id_ = "::".join([arquivo, *classes, nome])
        elif arquivo == "" and classname != "":
            # O Vitest põe o caminho no classname; os outros, a classe com pontos.
            arquivo = classname if "/" in classname else classname.replace(".", "/")
        if runner == "vitest":
            id_ = nome.replace(" > ", " ")
        falha = no.find("failure")
        if falha is None:
            falha = no.find("error")
        if falha is not None:
            estado = "falhou"
            mensagem = (falha.text or "").strip() or falha.get("message", "")
            # O Pest repete o nome do teste no começo da mensagem.
            if nome and mensagem.startswith(nome):
                mensagem = mensagem[len(nome) :].lstrip()
        elif no.find("skipped") is not None:
            estado, mensagem = "pulado", ""
        else:
            estado, mensagem = "passou", ""
        tempo = no.get("time")
        ms = float(tempo) * 1000 if tempo not in (None, "") else None
        return _teste(relativo(arquivo, raiz), nome, estado, ms, mensagem, id_)

    if raiz_xml.tag == "testcase":
        testes.append(caso(raiz_xml, ""))
    else:
        visitar(raiz_xml, raiz_xml.get("file") or "")
    return testes


def ler_jest(texto: str, raiz: Path) -> list[dict[str, Any]]:
    dados = json.loads(texto)
    testes: list[dict[str, Any]] = []
    estados = {"passed": "passou", "failed": "falhou", "pending": "pulado", "skipped": "pulado", "todo": "pulado", "disabled": "pulado"}
    for resultado in dados.get("testResults", []):
        arquivo = relativo(resultado.get("name", ""), raiz)
        afirmacoes = resultado.get("assertionResults") or []
        if not afirmacoes and resultado.get("status") == "failed":
            testes.append(_teste(arquivo, "(o arquivo não carregou)", "falhou", None, resultado.get("message", "")))
        for a in afirmacoes:
            nome = a.get("fullName") or a.get("title", "")
            teste = _teste(arquivo, nome, estados.get(a.get("status", ""), "pulado"), a.get("duration"), "\n".join(a.get("failureMessages") or []))
            # O fullName junta grupo e título só com um espaço: o título à parte liga o teste ao cenário.
            if a.get("title"):
                teste["titulo"] = a["title"]
            testes.append(teste)
    return testes


def _modulo_go(raiz: Path) -> str:
    achado = re.search(r"^module\s+(\S+)", _texto(raiz / "go.mod"), re.M)
    return achado.group(1) if achado else ""


def _pasta_go(pacote: str, modulo: str) -> str:
    if modulo and pacote == modulo:
        return "."
    if modulo and pacote.startswith(modulo + "/"):
        return pacote[len(modulo) + 1 :]
    return pacote


def ler_go(texto: str, raiz: Path) -> list[dict[str, Any]]:
    modulo = _modulo_go(raiz)
    finais: dict[tuple[str, str], dict[str, Any]] = {}
    saidas: dict[tuple[str, str], list[str]] = {}
    pacotes_com_teste: set[str] = set()
    pacotes_falhos: dict[str, str] = {}
    estados = {"pass": "passou", "fail": "falhou", "skip": "pulado"}
    for linha in texto.splitlines():
        try:
            evento = json.loads(linha)
        except json.JSONDecodeError:
            continue
        if not isinstance(evento, dict):
            continue
        pacote = evento.get("Package", "")
        teste = evento.get("Test")
        acao = evento.get("Action")
        if teste is None:
            if acao == "output":
                saidas.setdefault((pacote, ""), []).append(evento.get("Output", ""))
            if acao == "fail":
                pacotes_falhos[pacote] = "".join(saidas.get((pacote, ""), []))
            continue
        pacotes_com_teste.add(pacote)
        chave = (pacote, teste)
        if acao == "output":
            saidas.setdefault(chave, []).append(evento.get("Output", ""))
        elif acao in estados:
            finais[chave] = {"estado": estados[acao], "ms": float(evento.get("Elapsed") or 0) * 1000}
    testes = [
        _teste(_pasta_go(p, modulo), t, f["estado"], f["ms"], "".join(saidas.get((p, t), [])) if f["estado"] == "falhou" else "")
        for (p, t), f in finais.items()
    ]
    for pacote, saida in pacotes_falhos.items():
        if pacote not in pacotes_com_teste:
            testes.append(_teste(_pasta_go(pacote, modulo), "(o pacote não compilou)", "falhou", None, saida))
    return testes


_ANSI = re.compile(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;]*[A-Za-z]")
_CARGO_ALVO = re.compile(r"^\s*Running (?:unittests )?(\S.*?) \((.+)\)$")
_CARGO_DOC = re.compile(r"^\s*Doc-tests (\S+)$")
_CARGO_TESTE = re.compile(r"^test (.+) \.\.\. (ok|FAILED|ignored)(?:, .*)?$")
_CARGO_SECAO = re.compile(r"^---- (.+) (?:stdout|stderr) ----$")
_CARGO_SUFIXO = re.compile(r" - (?:should panic|compile fail|compile)$")
_CARGO_DOCTEST = re.compile(r"^(.+?) - ((?:.* )?\(line \d+\))$")
_CARGO_FALHOU = re.compile(r"^error: (?:test|doctest) failed\b")
_CARGO_FIM = re.compile(r"^error: \d+ targets? failed\b")
_CARGO_PROGRESSO = re.compile(r"^\s*(?:Compiling|Checking|Downloading|Downloaded|Updating|Locking|Blocking|Fresh) ")
_LIB = {"lib", "rlib", "dylib", "cdylib", "staticlib", "proc-macro"}


def saida_cargo(saida: str) -> str:
    """A saída sem as linhas JSON e as de progresso, que esconderiam o erro (D7)."""
    return "\n".join(l for l in saida.splitlines() if not l.startswith('{"reason":') and not _CARGO_PROGRESSO.match(l))


def _fim(texto: str) -> str:
    """O fim de um texto longo: num aborto, a causa é a última coisa escrita."""
    texto = texto.strip()
    return texto if len(texto) <= MAX_MENSAGEM else "…" + texto[1 - MAX_MENSAGEM :]


def _nome_pacote(manifesto: Path) -> str:
    """O `name` de [package], sem tomllib (o script aceita Python 3.9); senão, o nome da pasta."""
    secao = ""
    for linha in _texto(manifesto).splitlines():
        cabecalho = re.match(r"^\s*\[+([^\]]+)\]", linha)
        if cabecalho:
            secao = cabecalho.group(1).strip()
        achado = re.match(r"^\s*name\s*=\s*[\"']([^\"']+)[\"']", linha)
        if achado and secao == "package":
            return achado.group(1)
    return manifesto.parent.name


def _artefatos_cargo(linhas: list[str], raiz: Path) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    """Os alvos das linhas JSON: por executável, e os de lib pelo nome do crate."""
    por_executavel: dict[str, dict[str, Any]] = {}
    libs: dict[str, dict[str, Any]] = {}
    for linha in linhas:
        if not linha.startswith('{"reason":"compiler-artifact"'):
            continue
        try:
            dados = json.loads(linha)
        except json.JSONDecodeError:
            continue
        alvo = dados.get("target") or {}
        tipos, nome = set(alvo.get("kind") or []), alvo.get("name", "")
        e_lib = bool(tipos & _LIB)
        tipo = next((t for t in ("test", "example", "bench") if t in tipos), "bin")
        achado = {
            "manifesto": dados.get("manifest_path", ""),
            "nome": nome,
            "seletor": ["--lib"] if e_lib else [f"--{tipo}", nome],
            "src": relativo(alvo.get("src_path", ""), raiz),
        }
        if e_lib:
            libs.setdefault(nome.replace("-", "_"), achado)
        if dados.get("executable"):
            por_executavel[os.path.realpath(dados["executable"])] = achado
    return por_executavel, libs


def _arquivo_cargo(src: str, nome: str, raiz: Path) -> str:
    """`calc::tests::soma` num alvo `src/lib.rs` → `src/calc.rs`, se existir; senão, o do alvo (D4)."""
    base, partes = Path(src).parent, nome.split("::")[:-1]
    for corte in range(len(partes), 0, -1):
        modulo = base.joinpath(*partes[:corte])
        for candidato in (modulo.parent / f"{modulo.name}.rs", modulo / "mod.rs"):
            if (raiz / candidato).is_file():
                return candidato.as_posix()
    return src


def _modulo_cargo(arquivo: str, src: str) -> str:
    """O módulo de um arquivo do alvo (`src/calc/mod.rs` → `calc`); vazio na raiz do crate."""
    if arquivo == src:
        return ""
    try:
        partes = list(Path(arquivo).relative_to(Path(src).parent).with_suffix("").parts)
    except ValueError:
        return ""
    return "::".join(partes[:-1] if partes[-1:] == ["mod"] else partes)


def _blocos_cargo(linhas: list[str], raiz: Path) -> list[dict[str, Any]]:
    """Um bloco por binário de teste (ou por crate, nos doctests), com os testes e as falhas dele."""
    blocos: list[dict[str, Any]] = []
    bloco: dict[str, Any] | None = None
    secao: str | None = None
    nas_falhas = False
    for linha in linhas:
        if linha.startswith('{"reason":'):
            continue
        if secao is None:
            if _CARGO_FIM.match(linha):
                bloco = None
                continue
            alvo, doc = _CARGO_ALVO.match(linha), _CARGO_DOC.match(linha)
            executavel = os.path.realpath(raiz / alvo.group(2)) if alvo else ""
            if doc or alvo:
                bloco = {"executavel": executavel, "src": alvo.group(1) if alvo else "", "crate": doc.group(1) if doc else None,
                         "testes": {}, "mensagens": {}, "linhas": [], "aberto": False, "erro": False}
                blocos.append(bloco)
                nas_falhas = False
                continue
        if bloco is None:
            continue
        bloco["linhas"].append(linha)
        cabecalho = _CARGO_SECAO.match(linha) if nas_falhas else None
        if cabecalho and _CARGO_SUFIXO.sub("", cabecalho.group(1)) in bloco["testes"]:
            secao = _CARGO_SUFIXO.sub("", cabecalho.group(1))
            bloco["mensagens"].setdefault(secao, [])
        elif linha == "failures:":
            # A primeira abre as mensagens; a segunda, a lista final de nomes.
            nas_falhas, secao = True, None
        elif secao is not None:
            bloco["mensagens"][secao].append(linha)
        elif linha.startswith("test result:"):
            bloco["aberto"] = nas_falhas = False
        elif _CARGO_FALHOU.match(linha):
            bloco["erro"] = True
        elif not nas_falhas:
            if re.match(r"^running \d+ tests?$", linha):
                bloco["aberto"] = True
            achado = _CARGO_TESTE.match(linha)
            if achado:
                bloco["testes"][_CARGO_SUFIXO.sub("", achado.group(1))] = achado.group(2)
    return blocos


def ler_cargo(texto: str, raiz: Path, codigo: int = 0, esgotado: bool = False) -> list[dict[str, Any]] | None:
    """O texto do `cargo test`, com os alvos das linhas JSON (change cargo-test-runner, D3). None: nenhum alvo rodou."""
    texto = _ANSI.sub("", texto)
    linhas = texto.splitlines()
    por_executavel, libs = _artefatos_cargo(linhas, raiz)
    blocos = _blocos_cargo(linhas, raiz)
    if not blocos:
        return None
    estados = {"ok": "passou", "FAILED": "falhou", "ignored": "pulado"}
    pacotes: dict[str, str] = {}
    vistos: set[tuple[str, str]] = set()
    testes: list[dict[str, Any]] = []

    def juntar(arquivo: str, nome: str, id_: str, estado: str, mensagem: str, alvo: dict[str, Any], seletor: list[str]) -> None:
        manifesto = alvo.get("manifesto", "")
        if manifesto and manifesto not in pacotes:
            pacotes[manifesto] = _nome_pacote(Path(manifesto))
        # O painel conhece um teste pelo arquivo e pelo nome: um módulo em dois alvos repetiria o par.
        unico, n = nome, 1
        while (arquivo, unico) in vistos:
            unico = f"{nome} ({alvo.get('nome') or 'outro alvo'}{'' if n == 1 else f' {n}'})"
            n += 1
        vistos.add((arquivo, unico))
        teste = _teste(arquivo, unico, estado, None, mensagem, id_)
        teste["cargo"] = {"pacote": pacotes.get(manifesto, ""), "alvo": seletor, "modulo": _modulo_cargo(arquivo, alvo.get("src", arquivo))}
        testes.append(teste)

    for bloco in blocos:
        doc = bloco["crate"] is not None
        alvo = (libs.get(bloco["crate"]) if doc else por_executavel.get(bloco["executavel"])) or {}
        src = alvo.get("src") or bloco["src"] or "Cargo.toml"
        seletor = ["--doc"] if doc else alvo.get("seletor", [])
        for nome, estado in bloco["testes"].items():
            mensagem = "\n".join(bloco["mensagens"].get(nome, [])) if estado == "FAILED" else ""
            partes = _CARGO_DOCTEST.match(nome) if doc else None
            arquivo = partes.group(1) if partes else _arquivo_cargo(src, nome, raiz)
            juntar(arquivo, partes.group(2) if partes else nome, nome, estados[estado], mensagem, alvo, seletor)
        if bloco["erro"] and (bloco["aberto"] or "FAILED" not in bloco["testes"].values()):
            juntar(src, ALVO_SEM_RESULTADO, ALVO_SEM_RESULTADO, "falhou", _fim("\n".join(bloco["linhas"])), alvo, seletor)
    com_erro = codigo != 0 or any(_CARGO_FIM.match(l) for l in linhas)
    if com_erro and not esgotado and not any(t["estado"] == "falhou" for t in testes):
        juntar("Cargo.toml", CARGO_COM_ERRO, CARGO_COM_ERRO, "falhou", _fim(saida_cargo(texto)), {}, [])
    return testes


def aviso_cargo(tipo: str, alvo: str | None, pedidos: list[dict[str, Any]], testes: list[dict[str, Any]] | None) -> str | None:
    """Depois de `a` ou `x`: um teste pedido que não apareceu no resultado não some em silêncio (D5)."""
    if testes is None or any(t["nome"] in SINTETICAS for t in testes):
        return None

    def chave(t: dict[str, Any]) -> tuple[str, str]:
        # A linha faz parte do nome de um doctest, e muda quando o arquivo muda.
        return (t.get("cargo") or {}).get("pacote", ""), re.sub(r"\s*\(line \d+\)$", "", t["id"])

    if tipo == "arquivo":
        return None if any(t["arquivo"] == alvo for t in testes) else f"nenhum teste encontrado em {alvo}: t roda todos"
    rodaram = {chave(t) for t in testes}
    faltam = [t for t in pedidos if t["nome"] not in SINTETICAS and chave(t) not in rodaram]
    return f"{len(faltam)} dos testes pedidos não foram encontrados: t roda todos" if faltam else None


_CABECALHO_BUN = re.compile(r"^(\S[^()]*):$")
_LINHA_BUN = re.compile(r"^\((pass|fail|skip|todo)\) (.*?)(?: \[([\d.]+)(ms|s)\])?$")


def ler_bun(texto: str) -> list[dict[str, Any]]:
    """O texto do `claude plugin test`: `arquivo:` e `(pass|fail|skip) nome [ms]`; a falha vem recuada, depois."""
    testes: list[dict[str, Any]] = []
    arquivo = ""
    falha_aberta: dict[str, Any] | None = None
    linhas_falha: list[str] = []
    estados = {"pass": "passou", "fail": "falhou", "skip": "pulado", "todo": "pulado"}

    def fechar() -> None:
        nonlocal falha_aberta, linhas_falha
        if falha_aberta is not None:
            falha_aberta["mensagem"] = cortar("\n".join(linhas_falha).strip())
        falha_aberta, linhas_falha = None, []

    for linha in texto.splitlines():
        if falha_aberta is not None and linha.startswith("  "):
            linhas_falha.append(linha[2:])
            continue
        if falha_aberta is not None and linha.strip() == "" and linhas_falha and linhas_falha[-1] != "":
            # Uma linha vazia termina a mensagem, como o Bun imprime.
            fechar()
            continue
        fechar()
        achado = _LINHA_BUN.match(linha)
        if achado:
            valor = achado.group(3)
            ms = None if valor is None else float(valor) * (1000 if achado.group(4) == "s" else 1)
            teste = _teste(arquivo, achado.group(2), estados[achado.group(1)], ms)
            testes.append(teste)
            if achado.group(1) == "fail":
                falha_aberta = teste
            continue
        cabecalho = _CABECALHO_BUN.match(linha)
        if cabecalho and not linha.startswith(" "):
            arquivo = cabecalho.group(1)
    fechar()
    return testes


# ── Cobertura (design D3) ────────────────────────────────────────────────────


def _faixas(linhas: list[int]) -> list[list[int]]:
    faixas: list[list[int]] = []
    for n in sorted(set(linhas)):
        if faixas and n == faixas[-1][1] + 1:
            faixas[-1][1] = n
        else:
            faixas.append([n, n])
    return faixas


def arredondar(valor: float) -> float:
    return float(Decimal(str(valor)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _pct(cobertas: int, total: int) -> float:
    return 100.0 if total == 0 else cobertas * 100.0 / total


def ler_clover(texto: str, raiz: Path) -> dict[str, Any]:
    xml = ET.fromstring(texto)
    arquivos = []
    for arq in xml.iter("file"):
        metricas = arq.find("metrics")
        total = int(metricas.get("statements", "0")) if metricas is not None else 0
        cobertas = int(metricas.get("coveredstatements", "0")) if metricas is not None else 0
        sem = [int(l.get("num", "0")) for l in arq.findall("line") if l.get("type") == "stmt" and l.get("count") == "0"]
        arquivos.append({"arquivo": relativo(arq.get("name", ""), raiz), "pct": arredondar(_pct(cobertas, total)), "sem_cobertura": _faixas(sem)})
    projeto = xml.find("project/metrics")
    if projeto is None:
        projeto = xml.find(".//metrics")
    total = int(projeto.get("statements", "0")) if projeto is not None else 0
    cobertas = int(projeto.get("coveredstatements", "0")) if projeto is not None else 0
    return {"total": arredondar(_pct(cobertas, total)), "arquivos": arquivos}


def ler_json_summary(texto: str, raiz: Path) -> dict[str, Any]:
    dados = json.loads(texto)
    arquivos = [
        {"arquivo": relativo(nome, raiz), "pct": arredondar(float(valor.get("lines", {}).get("pct", 0))), "sem_cobertura": None}
        for nome, valor in dados.items()
        if nome != "total"
    ]
    return {"total": arredondar(float(dados.get("total", {}).get("lines", {}).get("pct", 0))), "arquivos": arquivos}


def ler_pytest_cov(texto: str, raiz: Path) -> dict[str, Any]:
    dados = json.loads(texto)
    arquivos = [
        {
            "arquivo": relativo(nome, raiz),
            "pct": arredondar(float(valor.get("summary", {}).get("percent_covered", 0))),
            "sem_cobertura": _faixas([int(n) for n in valor.get("missing_lines", [])]),
        }
        for nome, valor in dados.get("files", {}).items()
    ]
    return {"total": arredondar(float(dados.get("totals", {}).get("percent_covered", 0))), "arquivos": arquivos}


def ler_go_cover(texto: str, raiz: Path) -> dict[str, Any]:
    modulo = _modulo_go(raiz)
    blocos: dict[tuple[str, str], tuple[int, int, int, int]] = {}
    padrao = re.compile(r"^(.+):(\d+)\.\d+,(\d+)\.\d+ (\d+) (\d+)$")
    for linha in texto.splitlines():
        achado = padrao.match(linha.strip())
        if not achado:
            continue
        arquivo, inicio_, fim, stmts, conta = achado.groups()
        chave = (arquivo, linha.rsplit(" ", 2)[0])
        antes = blocos.get(chave)
        conta_ = int(conta) if antes is None else max(antes[3], int(conta))
        blocos[chave] = (int(inicio_), int(fim), int(stmts), conta_)
    por_arquivo: dict[str, list[tuple[int, int, int, int]]] = {}
    for (arquivo, _), bloco in blocos.items():
        por_arquivo.setdefault(arquivo, []).append(bloco)
    arquivos = []
    soma_total = soma_cobertas = 0
    for arquivo, lista in por_arquivo.items():
        total = sum(b[2] for b in lista)
        cobertas = sum(b[2] for b in lista if b[3] > 0)
        soma_total += total
        soma_cobertas += cobertas
        sem = [n for b in lista if b[3] == 0 for n in range(b[0], b[1] + 1)]
        arquivos.append({"arquivo": _pasta_go(arquivo, modulo), "pct": arredondar(_pct(cobertas, total)), "sem_cobertura": _faixas(sem)})
    return {"total": arredondar(_pct(soma_cobertas, soma_total)), "arquivos": arquivos}


def ler_lcov(texto: str, raiz: Path) -> dict[str, Any]:
    por_arquivo: dict[str, dict[int, int]] = {}
    atual: dict[int, int] = {}
    for linha in texto.splitlines():
        if linha.startswith("SF:"):
            atual = por_arquivo.setdefault(relativo(linha[3:].strip(), raiz), {})
        achado = re.match(r"^DA:(\d+),(\d+)", linha)
        if achado:
            n, conta = int(achado.group(1)), int(achado.group(2))
            atual[n] = max(atual.get(n, 0), conta)
    arquivos = [
        {
            "arquivo": arquivo,
            "pct": arredondar(_pct(sum(1 for c in contas.values() if c > 0), len(contas))),
            "sem_cobertura": _faixas([n for n, c in contas.items() if c == 0]),
        }
        for arquivo, contas in por_arquivo.items()
    ]
    todas = [c for contas in por_arquivo.values() for c in contas.values()]
    return {"total": arredondar(_pct(sum(1 for c in todas if c > 0), len(todas))), "arquivos": arquivos}


def ler_cobertura(config: dict[str, Any], raiz: Path) -> dict[str, Any] | None:
    formato = config.get("formato_cobertura")
    caminho = raiz / caminho_cov(config)
    if formato == "json-summary":
        caminho = caminho / "coverage-summary.json"
    if not caminho.is_file():
        return None
    texto = caminho.read_text(encoding="utf-8", errors="replace")
    leitor = {"clover": ler_clover, "json-summary": ler_json_summary, "pytest-cov": ler_pytest_cov, "go-cover": ler_go_cover, "lcov": ler_lcov}[formato]
    lida = leitor(texto, raiz)
    lida["arquivos"].sort(key=lambda a: (a["pct"], a["arquivo"]))
    lida["dica"] = None
    return lida


def dica_cobertura(runner: str, saida: str) -> str:
    for runners, padrao, dica in DICAS_COBERTURA:
        if runner in runners and padrao.search(saida):
            return dica
    return SEM_COBERTURA


# ── Execução (design D6) ─────────────────────────────────────────────────────


def _vivo(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def ler_trava(raiz: Path) -> dict[str, Any] | None:
    """A trava, se o dono está vivo; uma trava velha conta como nenhuma."""
    caminho = tmp_de(raiz) / "rodando.lock"
    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return dados if isinstance(dados, dict) and _vivo(int(dados.get("pid", 0))) else None


def pegar_trava(raiz: Path, argv: list[str]) -> bool:
    caminho = tmp_de(raiz) / "rodando.lock"
    tmp_de(raiz).mkdir(parents=True, exist_ok=True)
    for _ in range(2):
        try:
            fd = os.open(caminho, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
        except FileExistsError:
            if ler_trava(raiz) is not None:
                return False
            # Trava velha: o dono morreu.
            try:
                caminho.unlink()
            except FileNotFoundError:
                pass
            continue
        with os.fdopen(fd, "w", encoding="utf-8") as saida:
            json.dump({"pid": os.getpid(), "argv": argv, "desde": time.time()}, saida, ensure_ascii=False)
        return True
    return False


def soltar_trava(raiz: Path) -> None:
    try:
        (tmp_de(raiz) / "rodando.lock").unlink()
    except FileNotFoundError:
        pass


def rodar_processo(argv: list[str], raiz: Path, ambiente: dict[str, str] | None = None) -> tuple[int, str, bool]:
    """Roda num grupo novo; passou de LIMITE_S, SIGTERM no grupo e SIGKILL depois."""
    try:
        processo = subprocess.Popen(
            argv,
            cwd=raiz,
            env={**os.environ, **(ambiente or {})},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
        )
    except FileNotFoundError:
        return 127, f"comando não encontrado: {argv[0]}", False
    except PermissionError:
        return 126, f"sem permissão para rodar: {argv[0]}", False
    try:
        saida, _ = processo.communicate(timeout=LIMITE_S)
        return processo.returncode, saida.decode("utf-8", errors="replace"), False
    except subprocess.TimeoutExpired as estouro:
        saida = estouro.output or b""
        for sinal in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(processo.pid, sinal)
            except ProcessLookupError:
                pass
            try:
                saida, _ = processo.communicate(timeout=ESPERA_TERM_S)
                break
            except subprocess.TimeoutExpired as de_novo:
                saida = de_novo.output or saida
        codigo = processo.returncode if processo.returncode is not None else -9
        return codigo, (saida or b"").decode("utf-8", errors="replace"), True


def ler_resultado(config: dict[str, Any], raiz: Path, saida: str, codigo: int = 0, esgotado: bool = False) -> list[dict[str, Any]] | None:
    formato = config["formato"]
    runner = config.get("runner", "")
    try:
        if formato == "bun-texto":
            testes = ler_bun(saida)
            return testes if testes else None
        if formato == "cargo-texto":
            return ler_cargo(saida, raiz, codigo, esgotado)
        if formato == "go-json":
            testes = ler_go(saida, raiz)
            return testes if testes else None
        caminho = raiz / caminho_res(config)
        if not caminho.is_file() or caminho.stat().st_size == 0:
            return None
        texto = caminho.read_text(encoding="utf-8", errors="replace")
        return ler_jest(texto, raiz) if formato == "jest-json" else ler_junit(texto, raiz, runner)
    except (ET.ParseError, json.JSONDecodeError, ValueError):
        return None


def carimbo_agora() -> str:
    agora = dt.datetime.now()
    return agora.strftime("%Y-%m-%dT%H-%M-%S-") + f"{agora.microsecond // 1000:03d}"


def gravar_execucao(raiz: Path, execucao: dict[str, Any]) -> str:
    pasta_exec = execucoes_de(raiz)
    pasta_exec.mkdir(parents=True, exist_ok=True)
    base = execucao["carimbo"]
    nome, n = base, 2
    while (pasta_exec / f"{nome}.json").exists():
        nome, n = f"{base}-{n}", n + 1
    execucao["carimbo"] = nome
    gravar_atomico(pasta_exec / f"{nome}.json", json.dumps(execucao, ensure_ascii=False, indent=1) + "\n", tmp_de(raiz))
    return nome


def ler_execucoes(raiz: Path) -> list[dict[str, Any]]:
    """As execuções gravadas, da mais antiga à mais recente."""
    lidas = []
    for arquivo in sorted(execucoes_de(raiz).glob("*.json")):
        try:
            dados = json.loads(arquivo.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(dados, dict) and isinstance(dados.get("testes"), list):
            dados["carimbo"] = arquivo.stem
            lidas.append(dados)
    return lidas


def podar(raiz: Path) -> None:
    """Fica com as 30 mais recentes, mais a última `todos` e a última `cobertura` (spec, histórico)."""
    execucoes = ler_execucoes(raiz)
    manter = {e["carimbo"] for e in execucoes[-MAX_EXECUCOES:]}
    for tipo in ("todos", "cobertura"):
        ultima = next((e for e in reversed(execucoes) if e.get("tipo") == tipo), None)
        if ultima is not None:
            manter.add(ultima["carimbo"])
    for e in execucoes:
        if e["carimbo"] not in manter:
            try:
                (execucoes_de(raiz) / f"{e['carimbo']}.json").unlink()
            except FileNotFoundError:
                pass


def limpar_saidas(config: dict[str, Any], raiz: Path) -> None:
    """Tira o resultado e a cobertura da execução anterior, para não lê-los de novo."""
    for relativo_ in (caminho_res(config), caminho_cov(config)):
        if relativo_ == "":
            continue
        alvo = raiz / relativo_
        if alvo.is_dir():
            for filho in sorted(alvo.rglob("*"), reverse=True):
                if filho.is_dir() and not filho.is_symlink():
                    filho.rmdir()
                else:
                    filho.unlink()
        elif alvo.exists() or alvo.is_symlink():
            alvo.unlink()


def cmd_rodar(raiz: Path, tipo: str, alvo: str | None, hash_: str | None, so_argv: bool = False) -> dict[str, Any]:
    """Roda a suíte e grava a execução; com `so_argv`, só devolve o argv e o hash do config lido, sem rodar."""
    try:
        config, conteudo = ler_config(raiz)
    except ErroConfig as erro:
        return {"erro": str(erro), "motivo": "config"}
    if hash_ is not None and hash_de(conteudo) != hash_:
        return {"erro": "o config mudou desde a confirmação", "motivo": "config-mudou"}
    runner = config.get("runner", "")
    aviso = None
    if tipo == "cobertura" and not config.get("comando_cobertura"):
        return {"erro": PLUGIN_SEM_COBERTURA if runner == "claude-plugin" else CONFIG_SEM_COBERTURA, "motivo": "sem-cobertura"}
    falhas: list[dict[str, Any]] = []
    if tipo == "falhados":
        anteriores = ler_execucoes(raiz)
        falhas = [t for t in (anteriores[-1]["testes"] if anteriores else []) if t.get("estado") == "falhou"]
        if not falhas:
            return {"erro": "nenhum teste falhou na última execução", "motivo": "sem-falhas"}
    if tipo == "arquivo" and not alvo:
        return {"erro": "a roda o arquivo de teste do cursor, nas sub-abas Execução e Lentos", "motivo": "sem-alvo"}
    if runner == "claude-plugin" and tipo in ("arquivo", "falhados"):
        aviso = SO_TUDO
    if runner == "cargo" and tipo in ("arquivo", "falhados"):
        if tipo == "arquivo":
            falhas = [t for e in ler_execucoes(raiz) for t in e["testes"] if t.get("arquivo") == alvo]
        filtro = filtro_cargo(tipo, alvo, falhas)
        aviso = CARGO_JUNTO if filtro is None or filtro[2] else None
    argv = montar_argv(config, tipo, alvo, falhas)
    if so_argv:
        return {"argv": argv, "hash": hash_de(conteudo), "aviso": aviso}
    garantir_gitignore(raiz)
    if not pegar_trava(raiz, argv):
        return {"erro": "outra execução em andamento neste projeto", "motivo": "ocupado"}
    try:
        limpar_saidas(config, raiz)
        comeco = time.monotonic()
        # Sem isto, e com o stdin vazio, o cargo-llvm-cov instalaria o llvm-tools sem perguntar.
        ambiente = {"CARGO_LLVM_COV_SETUP": "no"} if runner == "cargo" else None
        codigo, saida, esgotado = rodar_processo(argv, raiz, ambiente)
        duracao = int((time.monotonic() - comeco) * 1000)
        testes = ler_resultado(config, raiz, saida, codigo, esgotado)
        if runner == "cargo":
            saida = saida_cargo(_ANSI.sub("", saida))
            if tipo in ("arquivo", "falhados") and not esgotado:
                aviso = aviso_cargo(tipo, alvo, falhas, testes) or aviso
        cobertura = None
        if tipo == "cobertura":
            cobertura = ler_cobertura(config, raiz)
            if cobertura is None:
                cobertura = {"total": None, "arquivos": [], "dica": dica_cobertura(runner, saida)}
        execucao = {
            "carimbo": carimbo_agora(),
            "runner": runner,
            "tipo": tipo,
            "comando": argv,
            "duracao_ms": duracao,
            "saida": codigo,
            "tempo_esgotado": esgotado,
            "saida_inicio": inicio(saida),
            "sem_resultado": testes is None,
            "aviso": aviso,
            "testes": testes or [],
            "cobertura": cobertura,
        }
        gravar_execucao(raiz, execucao)
        podar(raiz)
        return execucao
    finally:
        soltar_trava(raiz)


# ── Painel ───────────────────────────────────────────────────────────────────


def _resumo(execucao: dict[str, Any] | None) -> dict[str, Any] | None:
    if execucao is None:
        return None
    contagem = {"passou": 0, "falhou": 0, "pulado": 0}
    for t in execucao["testes"]:
        contagem[t.get("estado", "pulado")] = contagem.get(t.get("estado", "pulado"), 0) + 1
    return {**execucao, "contagem": contagem}


def lentos(execucoes: list[dict[str, Any]]) -> list[dict[str, Any]] | None:
    ultima = next((e for e in reversed(execucoes) if e.get("tipo") == "todos"), None)
    if ultima is None:
        return None
    com_tempo = [t for t in ultima["testes"] if t.get("ms") is not None and t.get("estado") != "pulado"]
    com_tempo.sort(key=lambda t: -t["ms"])
    return [{"arquivo": t["arquivo"], "nome": t["nome"], "ms": t["ms"]} for t in com_tempo[:MAX_LENTOS]]


def lentos_sem_tempo(execucoes: list[dict[str, Any]]) -> bool:
    """A última `todos` rodou testes, e o runner não disse o tempo de nenhum."""
    ultima = next((e for e in reversed(execucoes) if e.get("tipo") == "todos"), None)
    rodaram = [t for t in ultima["testes"] if t.get("estado") != "pulado"] if ultima else []
    return bool(rodaram) and all(t.get("ms") is None for t in rodaram)


def instaveis(execucoes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Duas trocas ou mais nas 10 completas mais recentes em que o teste rodou (pulado não conta)."""
    historico: dict[tuple[str, str], list[str]] = {}
    for e in execucoes:
        if e.get("tipo") not in COMPLETAS:
            continue
        for t in e["testes"]:
            if t.get("estado") in ("passou", "falhou"):
                historico.setdefault((t["arquivo"], t["nome"]), []).append(t["estado"])
    achados = []
    for (arquivo, nome), estados in historico.items():
        janela = estados[-JANELA_INSTAVEIS:]
        trocas = sum(1 for a, b in zip(janela, janela[1:]) if a != b)
        if trocas >= 2:
            achados.append({"arquivo": arquivo, "nome": nome, "passou": janela.count("passou"), "falhou": janela.count("falhou")})
    achados.sort(key=lambda a: (-a["falhou"], a["arquivo"], a["nome"]))
    return achados


def cobertura_painel(execucoes: list[dict[str, Any]]) -> dict[str, Any] | None:
    com = [e for e in execucoes if e.get("tipo") == "cobertura" and isinstance(e.get("cobertura"), dict)]
    if not com:
        return None
    ultima = com[-1]
    cob = ultima["cobertura"]
    anterior = next((e for e in reversed(com[:-1]) if e["cobertura"].get("total") is not None), None)
    diferenca = None
    comparavel = None
    if cob.get("total") is not None and anterior is not None:
        comparavel = anterior.get("runner") == ultima.get("runner") and anterior.get("comando") == ultima.get("comando")
        if comparavel:
            diferenca = arredondar(arredondar(cob["total"]) - arredondar(anterior["cobertura"]["total"]))
    return {
        "carimbo": ultima["carimbo"],
        "total": cob.get("total"),
        "dica": cob.get("dica"),
        "arquivos": cob.get("arquivos", []),
        "diferenca_pp": diferenca,
        "comparavel": comparavel,
        "saida_inicio": ultima.get("saida_inicio", "") if cob.get("total") is None else "",
    }


_SECAO = re.compile(r"^##\s+(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements\s*$", re.I)
_REQUISITO = re.compile(r"^###\s+Requirement:\s*(.+?)\s*$")
_CENARIO = re.compile(r"^####\s+Scenario:\s*(.+?)\s*$")


def cenarios_de(texto: str, delta: bool) -> dict[str, str]:
    """Cada cenário e o requisito dele, na ordem do arquivo; um nome repetido fica com o primeiro."""
    achados: dict[str, str] = {}
    secao = None
    requisito = ""
    for linha in texto.splitlines():
        cabecalho = _SECAO.match(linha)
        if cabecalho:
            secao = cabecalho.group(1).upper()
            requisito = ""
            continue
        if linha.startswith("## "):
            secao = None
        dono = _REQUISITO.match(linha)
        if dono:
            requisito = dono.group(1)
        achado = _CENARIO.match(linha)
        if achado and (not delta or secao in ("ADDED", "MODIFIED")):
            achados.setdefault(achado.group(1), requisito)
    return achados


def _so_palavras(texto: str) -> str:
    """Sem acentos, e com `_`, espaços e pontuação iguais: um cenário e um nome de função."""
    sem_acentos = "".join(c for c in unicodedata.normalize("NFD", texto.casefold()) if not unicodedata.combining(c))
    return re.sub(r"[\W_]+", " ", sem_acentos).strip()


# ── Ligação entre teste e cenário (change create-tests-from-specs) ───────────

# O que separa o grupo do título no nome gravado, e a palavra que o runner põe antes dele (D1).
SEPARADOR = {"vitest": " > ", "claude-plugin": " > ", "pest": " → ", "go": "/", "cargo": "::"}
PREFIXO = {"cargo": "test", "phpunit": "test", "pytest": "test", "go": "test", "pest": "it"}


def _titulos(teste: dict[str, Any], runner: str) -> list[tuple[str, str]]:
    """As formas do título, da mais curta à mais longa: (o que vem antes no nome, a forma)."""
    nome = teste["nome"]
    separador = SEPARADOR.get(runner)
    cortes = [0]
    if separador:
        cortes += [m.end() for m in re.finditer(re.escape(separador), nome)]
    if runner == "cargo":
        # Só a função: um módulo com o nome do cenário não o cobre.
        cortes = cortes[-1:]
    formas = [(nome[:c], nome[c:]) for c in reversed(cortes)]
    titulo = teste.get("titulo")
    if runner == "jest" and titulo:
        formas.insert(0, (nome[: -len(titulo)] if nome.endswith(titulo) else nome, titulo))
    return formas


def _sem_prefixo(palavras: str, runner: str) -> str:
    prefixo = PREFIXO.get(runner)
    return palavras[len(prefixo) + 1 :] if prefixo and palavras.startswith(prefixo + " ") else palavras


def _resto(forma: str, alvo: str, runner: str) -> str:
    """O que a forma traz depois do cenário, como foi escrito."""
    for fim in range(len(forma) + 1):
        lido = _so_palavras(forma[:fim])
        if lido.startswith(alvo) or _sem_prefixo(lido, runner).startswith(alvo):
            return forma[fim:]
    return ""


_CAMELO = re.compile(r"(?<=[a-z0-9à-ÿ])(?=[A-ZÀ-Þ])|(?<=[A-ZÀ-Þ])(?=[A-ZÀ-Þ][a-zà-ÿ])")


def _citados(texto: str, dominios: list[str]) -> set[str]:
    """Os domínios em palavras inteiras no texto; o trecho de um não serve a outro contido nele (D2)."""
    resto = f" {_so_palavras(_CAMELO.sub(' ', texto))} "
    achados = set()
    for dominio in sorted(dominios, key=lambda d: -len(_so_palavras(d))):
        palavras = _so_palavras(dominio)
        if palavras and f" {palavras} " in resto:
            achados.add(dominio)
            resto = resto.replace(f" {palavras} ", " | ")
    return achados


class _Ligacao:
    """Os testes de uma execução completa, prontos para dizer quais cobrem um cenário."""

    def __init__(self, execucao: dict[str, Any]) -> None:
        self.runner = str(execucao.get("runner", ""))
        self.testes = []
        for teste in execucao["testes"]:
            if teste["nome"] in SINTETICAS:
                continue
            formas = []
            for antes, forma in _titulos(teste, self.runner):
                palavras = _so_palavras(forma)
                formas.append((antes, forma, palavras, _sem_prefixo(palavras, self.runner)))
            self.testes.append((teste, normalizar(teste["nome"]), formas))

    def _sobras(self, cenario: str) -> list[tuple[str, str, str]]:
        """Por teste com o nome do cenário: o arquivo, e o que o nome traz antes e depois dele."""
        alvo = _so_palavras(cenario)
        if alvo == "":
            # Um cenário só de pontuação: vale o nome inteiro, menos numa função Rust.
            texto = normalizar(cenario)
            if self.runner == "cargo" or texto == "":
                return []
            return [(t["arquivo"], "", nome[len(texto) :]) for t, nome, _ in self.testes if nome.startswith(texto)]
        achados = []
        for teste, _, formas in self.testes:
            for antes, forma, palavras, curtas in formas:
                if palavras.startswith(alvo) or curtas.startswith(alvo):
                    achados.append((teste["arquivo"], antes, forma))
                    break
        return [(arquivo, antes, _resto(forma, alvo, self.runner)) for arquivo, antes, forma in achados]

    def estado(self, cenario: str, dominio: str, repetido_em: list[str], conhecidos: list[str]) -> tuple[bool, bool]:
        """(tem teste neste domínio, há teste com o nome que não diz de qual domínio é)."""
        if not repetido_em:
            return bool(self._sobras(cenario)), False
        possiveis = {dominio, *repetido_em}
        sem_dominio = False
        for arquivo, antes, depois in self._sobras(cenario):
            citados = (_citados(antes, conhecidos) | _citados(depois, conhecidos)) & possiveis
            if not citados and not Path(arquivo).is_absolute():
                citados = _citados(arquivo, conhecidos) & possiveis
            if dominio in citados:
                return True, False
            sem_dominio = sem_dominio or not citados
        return False, sem_dominio


# As palavras que não podem ser o nome de uma função Rust.
RESERVADAS_RUST = set(
    "abstract as async await become box break const continue crate do dyn else enum extern false final fn for gen if impl in let loop "
    "macro match mod move mut override priv pub ref return self static struct super trait true try type typeof unsafe unsized use "
    "virtual where while yield".split()
)


def _limpo(texto: str) -> str:
    """Para um texto que vai ao prompt: uma linha, sem aspas duplas e sem `@`, que anexaria um arquivo."""
    return re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f\x7f-\x9f@]", " ", texto).replace('"', "'")).strip()


def nome_de_teste(cenario: str, runner: str) -> str:
    """O nome que liga um teste novo ao cenário (D5); vazio quando o runner pede uma função e não há palavra."""
    if runner not in ("cargo", "pytest", "phpunit"):
        return _limpo(cenario)
    funcao = _so_palavras(cenario).replace(" ", "_")
    if funcao == "":
        return ""
    if runner == "cargo":
        return f"test_{funcao}" if funcao[0].isdigit() or funcao in RESERVADAS_RUST else funcao
    return f"test_{funcao}"


def lugar_de_teste(dominio: str, runner: str) -> str:
    """O nome do módulo, arquivo, função ou grupo que cita o domínio (D5)."""
    palavras = _so_palavras(dominio).split()
    junto = "".join(p.capitalize() for p in palavras)
    if runner == "cargo":
        return "_".join(palavras)
    if runner == "pytest":
        return f"test_{'_'.join(palavras)}.py"
    if runner == "phpunit":
        return f"{junto}Test.php"
    if runner == "go":
        return f"Test{junto}"
    if runner in ("pest", "vitest", "jest", "claude-plugin"):
        return _limpo(dominio)
    return "-".join(palavras)


def _pedido(cenario: str, dominio: str, runner: str) -> tuple[str, str]:
    """`nome_pedido` e `lugar`, como o pedido os escreve."""
    nome, lugar = nome_de_teste(cenario, runner), lugar_de_teste(dominio, runner)
    nomes = {"cargo": f"função `{nome}`", "pytest": f"função `{nome}`", "phpunit": f"método `{nome}`", "go": f'`t.Run("{nome}", …)`'}
    lugares = {"cargo": f"módulo `{lugar}`", "pytest": f"arquivo `{lugar}`", "phpunit": f"arquivo `{lugar}`", "go": f"função `{lugar}`"}
    if runner in ("pest", "vitest", "jest", "claude-plugin"):
        lugares[runner] = f'grupo `describe("{lugar}", …)`'
    return nomes.get(runner, f'título "{nome}"') if nome else "", lugares.get(runner, f"arquivo com `{lugar}` no nome")


def specs_painel(raiz: Path, execucoes: list[dict[str, Any]], runner: str = "") -> dict[str, Any]:
    """`runner`: o dos testes novos; a ligação usa o da execução."""
    base = raiz / "openspec"
    if not base.is_dir():
        return {"existe": False, "completa": False, "linhas": []}
    completa = next((e for e in reversed(execucoes) if e.get("tipo") in COMPLETAS and not e.get("sem_resultado")), None)
    ligacao = _Ligacao(completa) if completa is not None else None

    def ler(pasta_specs: Path, delta: bool) -> dict[str, tuple[Path, dict[str, str]]]:
        return {s.parent.relative_to(pasta_specs).as_posix(): (s, cenarios_de(_texto(s), delta)) for s in sorted(pasta_specs.glob("**/spec.md"))}

    def linha(tipo: str, nome: str, specs: dict[str, tuple[Path, dict[str, str]]], donos: dict[str, set[str]], conhecidos: list[str]) -> dict[str, Any]:
        faltam = []
        total = 0
        for dominio, (arquivo, cenarios) in specs.items():
            for cenario, requisito in cenarios.items():
                total += 1
                repetido_em = sorted(donos[_chave(cenario)] - {dominio})
                tem, sem_dominio = ligacao.estado(cenario, dominio, repetido_em, conhecidos) if ligacao else (False, False)
                if tem:
                    continue
                nome_pedido, lugar = _pedido(cenario, dominio, runner)
                faltam.append(
                    {
                        "cenario": cenario,
                        "dominio": dominio,
                        "requisito": requisito,
                        "arquivo": arquivo.relative_to(raiz).as_posix(),
                        "repetido_em": repetido_em,
                        "sem_dominio": sem_dominio,
                        "nome_pedido": nome_pedido,
                        "lugar": lugar,
                    }
                )
        return {
            "tipo": tipo,
            "nome": nome,
            "arquivo": next((a.relative_to(raiz).as_posix() for a, _ in specs.values()), ""),
            "total": total,
            "com_teste": total - len(faltam) if ligacao else None,
            "sem_teste": [f["cenario"] for f in faltam],
            "faltam": faltam,
        }

    principais = ler(base / "specs", False)
    donos = _donos(principais)
    linhas = [linha("spec", nome, {nome: spec}, donos, list(principais)) for nome, spec in principais.items()]
    mudancas = base / "changes"
    for change in sorted(p for p in mudancas.glob("*") if p.is_dir() and p.name != "archive") if mudancas.is_dir() else []:
        deltas = ler(change / "specs", True)
        # Só esta change entra na conta: o rascunho de uma não muda a linha de outra, nem a das specs.
        linhas.append(linha("change", change.name, deltas, _donos(principais, deltas), list({**principais, **deltas})))
    return {"existe": True, "completa": completa is not None, "linhas": linhas}


def _chave(cenario: str) -> str:
    return _so_palavras(cenario) or normalizar(cenario)


def _donos(*grupos: dict[str, tuple[Path, dict[str, str]]]) -> dict[str, set[str]]:
    """Os domínios de cada nome de cenário."""
    donos: dict[str, set[str]] = {}
    for grupo in grupos:
        for dominio, (_, cenarios) in grupo.items():
            for cenario in cenarios:
                donos.setdefault(_chave(cenario), set()).add(dominio)
    return donos


def cmd_painel(raiz: Path) -> dict[str, Any]:
    config = config_erro = hash_ = None
    try:
        config, conteudo = ler_config(raiz)
        hash_ = hash_de(conteudo)
    except ErroConfig as erro:
        config_erro = None if str(erro) == "sem config" else str(erro)
    execucoes = ler_execucoes(raiz)
    trava = ler_trava(raiz)
    detectado = detectar_runner(raiz) if config is None and config_erro is None else None
    return {
        "raiz": str(raiz),
        "config": config,
        "config_erro": config_erro,
        "hash": hash_,
        "detectado": detectado,
        "rodando": None if trava is None else {"argv": trava.get("argv", []), "desde": trava.get("desde")},
        "execucoes": len(execucoes),
        "ultima": _resumo(execucoes[-1] if execucoes else None),
        "cobertura": cobertura_painel(execucoes),
        "lentos": lentos(execucoes),
        "lentos_sem_tempo": lentos_sem_tempo(execucoes),
        "instaveis": instaveis(execucoes),
        "specs": specs_painel(raiz, execucoes, str((config or {}).get("runner") or detectado or "")),
    }


# ── Entrada ──────────────────────────────────────────────────────────────────


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="qualidade.py", description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_det = sub.add_parser("detectar")
    p_det.add_argument("--gravar", action="store_true")
    p_rod = sub.add_parser("rodar")
    p_rod.add_argument("--tipo", choices=TIPOS, required=True)
    p_rod.add_argument("--alvo")
    p_rod.add_argument("--hash")
    p_rod.add_argument("--so-argv", action="store_true")
    p_pai = sub.add_parser("painel")
    p_pai.add_argument("--json", action="store_true")
    for p in (p_det, p_rod, p_pai):
        p.add_argument("--raiz", required=True)
    args = parser.parse_args(argv)
    raiz = Path(args.raiz)
    if not raiz.is_dir():
        emitir({"erro": f"raiz não existe: {raiz}"})
        return 0
    if args.cmd == "detectar":
        emitir(cmd_detectar(raiz, args.gravar))
    elif args.cmd == "rodar":
        emitir(cmd_rodar(raiz, args.tipo, args.alvo, args.hash, args.so_argv))
    else:
        emitir(cmd_painel(raiz))
    return 0


if __name__ == "__main__":
    sys.exit(main())
