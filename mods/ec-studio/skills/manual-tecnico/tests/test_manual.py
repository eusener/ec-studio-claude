"""Testes do manual.py do plugin. Rode com:

    python3 -m unittest discover mods/ec-studio/skills/manual-tecnico/tests

Cada teste com o nome de um cenário das specs da change project-tech-manual leva o nome dele.
"""
from __future__ import annotations

import json
import re
import tempfile
import unittest
from pathlib import Path

import apoio


class Fixture(unittest.TestCase):
    """Um diretório temporário por teste."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        # O caminho real, como o manual.py o devolve: no macOS, /var é um link para /private/var.
        self.tmp = Path(self._tmp.name).resolve()

    def tearDown(self) -> None:
        self._tmp.cleanup()


class Fixtures(Fixture):
    def test_fixture_core_igual_em_duas_montagens(self) -> None:
        saidas = []
        for i in range(2):
            destino = self.tmp / str(i)
            destino.mkdir()
            raiz = apoio.construir_core(destino)
            codigo, out, err = apoio.rodar(apoio.ORIGINAL, raiz, "status", "--detalhe")
            self.assertEqual(codigo, 0, err)
            saidas.append(apoio.normalizar(out, raiz))
        self.assertEqual(saidas[0], saidas[1])
        self.assertIn("[DESATUALIZADO]", saidas[0])

    def test_fixture_py_carrega(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        dados = raiz / "manual_tecnico" / "dados"
        config = json.loads((dados / "config.json").read_text(encoding="utf-8"))
        manifesto = json.loads((dados / "modulos.json").read_text(encoding="utf-8"))
        self.assertEqual(config["repositorios"], {"app": "."})
        self.assertEqual([m["num"] for m in manifesto["modulos"]], ["01", "02"])
        self.assertNotIn("{{", json.dumps(manifesto))
        self.assertEqual(apoio.git(raiz, "status", "--porcelain"), "")



def ler_json(caminho: Path) -> dict:
    return json.loads(caminho.read_text(encoding="utf-8"))


def gravar_json(caminho: Path, dados: object) -> None:
    caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def painel(raiz: Path) -> dict:
    codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "painel", "--json")
    assert codigo == 0, err
    return json.loads(out)


def textos(itens: list[dict]) -> list[str]:
    return [i["txt"] for i in itens]


class Raiz(Fixture):
    """2.1: a raiz do manual."""

    def test_sem_manual(self) -> None:
        apoio.iniciar(self.tmp)
        codigo, out, err = apoio.rodar(apoio.SCRIPT, self.tmp, "status")
        self.assertEqual(codigo, 2)
        self.assertEqual(err.strip(), f"manual_tecnico/ não encontrado a partir de {self.tmp}")
        self.assertNotIn("Traceback", err)

    def test_manual_numa_subpasta(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        codigo, out, err = apoio.rodar(apoio.SCRIPT, self.tmp, "--raiz", str(self.tmp), "status")
        self.assertEqual(codigo, 0, err)
        self.assertIn("[DESATUALIZADO]", out)
        codigo, out, _ = apoio.rodar(apoio.SCRIPT, self.tmp, "painel", "--raiz", str(self.tmp))
        self.assertEqual(json.loads(out)["raiz"], str(raiz))

    def test_importar_sem_manual(self) -> None:
        modulo = apoio.importar_manual()
        self.assertTrue(callable(modulo.achar_raiz))


class Configuracao(Fixture):
    """2.2 a 2.4: config.json, padrões e prompt."""

    def test_manual_do_coreplatform(self) -> None:
        a, b = self.tmp / "a", self.tmp / "b"
        a.mkdir()
        b.mkdir()
        ra, rb = apoio.construir_core(a), apoio.construir_core(b)
        # Um módulo sem página e um resumo fora do formato, para o validar ter o que dizer.
        for raiz in (ra, rb):
            (raiz / "manual_tecnico" / "modulos" / "03-notificacoes.html").unlink()
            with (raiz / "manual_tecnico" / "dados" / "resumos" / "01.txt").open("a", encoding="utf-8") as f:
                f.write("- Urgente | fora do formato\n")
        comandos = [["status"], ["status", "--detalhe"], ["status", "--json"], ["status", "05", "--detalhe"],
                    ["cobertura"], ["cobertura", "--detalhe"], ["validar"], ["validar", "01"], ["prompt", "05"],
                    ["prompt", "01"], ["prompt", "03"], ["indice"]]
        for comando in comandos:
            with self.subTest(comando=comando):
                o = apoio.rodar(apoio.ORIGINAL, ra, *comando)
                n = apoio.rodar(apoio.SCRIPT, rb, *comando)
                self.assertEqual((o[0], apoio.normalizar(o[1], ra), apoio.normalizar(o[2], ra)),
                                 (n[0], apoio.normalizar(n[1], rb), apoio.normalizar(n[2], rb)))
        indice = [apoio.normalizar((r / "manual_tecnico" / "index.html").read_text(encoding="utf-8"), r)
                  for r in (ra, rb)]
        self.assertEqual(indice[0], indice[1])
        self.assertFalse((rb / "manual_tecnico" / "dados" / "config.json").exists())

    def test_projeto_python(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "cobertura", "--json")
        self.assertEqual(codigo, 0, err)
        arquivos = [a for g in json.loads(out)["grupos"] for a in g["arquivos"]]
        self.assertEqual(sorted(arquivos), ["src/app/jobs/agenda.py", "src/app/relatorios/csv.py",
                                            "src/app/relatorios/pdf.py"])
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "prompt", "01")
        self.assertEqual(codigo, 0, err)
        self.assertIn("stack: Python 3.13, FastAPI, SQLAlchemy", out)
        self.assertNotIn("Laravel", out)
        self.assertIn("- app (", out)

    def test_configuracao_parcial(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        gravar_json(raiz / "manual_tecnico" / "dados" / "config.json", {"repositorios": {"app": "."}})
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "prompt", "01")
        self.assertEqual(codigo, 0, err)
        self.assertIn("stack: não descrita", out)
        for proibido in ("Laravel", "Next.js", "artisan", ".php"):
            self.assertNotIn(proibido, out)
        self.assertEqual(painel(raiz)["limiar"], 3)

    def test_regex_invalida(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        gravar_json(raiz / "manual_tecnico" / "dados" / "config.json",
                    {"repositorios": {"app": "."}, "segredos": [{"regex": "tok_[", "rotulo": "token"}]})
        pagina = raiz / "manual_tecnico" / "dados" / "resumos" / "01.txt"
        pagina.write_text(pagina.read_text(encoding="utf-8") + "- Baixa | chave AKIA0123456789ABCDEF | x:1\n",
                          encoding="utf-8")
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "validar")
        self.assertEqual(codigo, 1)
        self.assertIn("ERRO: regex inválida em segredos[0]", out)
        self.assertIn("possível segredo (chave AWS)", out)

    def test_json_invalido(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        (raiz / "manual_tecnico" / "dados" / "config.json").write_text("{ nao e json", encoding="utf-8")
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "status")
        self.assertEqual(codigo, 3)
        self.assertTrue(err.startswith("config.json inválido: "), err)
        self.assertEqual(len(err.strip().splitlines()), 1)
        self.assertNotIn("Traceback", err)

    def test_campo_desconhecido(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        gravar_json(raiz / "manual_tecnico" / "dados" / "config.json", {"repositorios": {"app": "."}, "cor": "azul"})
        dados = painel(raiz)
        self.assertIn('config.json: campo desconhecido "cor"', textos(dados["validacao"]["avisos"]))

    def test_repositorio_inexistente(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        gravar_json(raiz / "manual_tecnico" / "dados" / "config.json",
                    {"repositorios": {"app": ".", "web": "../web"}})
        dados = painel(raiz)
        self.assertIn('repositório "web" não encontrado em ../web', textos(dados["validacao"]["erros"]))
        self.assertEqual(dados["heads"]["web"], None)

    def test_regras_no_prompt(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        config = ler_json(raiz / "manual_tecnico" / "dados" / "config.json")
        config["proibidos"] = ["php artisan tinker"]
        gravar_json(raiz / "manual_tecnico" / "dados" / "config.json", config)
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "prompt", "02")
        self.assertEqual(codigo, 0, err)
        for trecho in ("`php artisan tinker`", "migrations", "seeders", "testes", "banco de dados"):
            self.assertIn(trecho, out)


class Painel(Fixture):
    """2.5 a 2.7: a saída do painel, os valores conferidos e os segredos."""

    def test_leitura_do_painel(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        antes = apoio.git(raiz, "status", "--porcelain"), apoio.git(raiz.parent / "frontend", "status", "--porcelain")
        dados = painel(raiz)
        modulos = {m["num"]: m for m in dados["modulos"]}
        self.assertEqual(list(modulos), ["01", "03", "05"])
        self.assertEqual(modulos["05"]["alteracoes"], 4)
        self.assertTrue(modulos["05"]["desatualizado"])
        self.assertFalse(modulos["01"]["desatualizado"])
        self.assertEqual(len(modulos["05"]["problemas"]["Crítica"]), 1)
        self.assertEqual(dados["criticos"], [{"txt": "Estorno pode ser pedido duas vezes",
                                              "evid": "app/Services/PagamentoService.php:3", "modulos": ["05"]}])
        self.assertEqual(dados["contagem"], {"Crítica": 1, "Alta": 2, "Média": 1, "Baixa": 1})
        self.assertEqual([b["arquivo"] for b in dados["benchmarks"]], ["cache-de-cobranca.html"])
        self.assertEqual(set(dados["heads"]), {"backend", "frontend"})
        self.assertEqual(dados["cobertura"]["total"], 3)
        self.assertEqual(dados["cobertura"]["grupos"][0]["grupo"], "app/Services")
        self.assertEqual(dados["validacao"], {"erros": [], "avisos": []})
        depois = apoio.git(raiz, "status", "--porcelain"), apoio.git(raiz.parent / "frontend", "status", "--porcelain")
        self.assertEqual(antes, depois)

    def test_cobertura_json_igual_no_painel(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        _, out, _ = apoio.rodar(apoio.SCRIPT, raiz, "cobertura", "--json", "--profundidade", "2")
        self.assertEqual(json.loads(out), painel(raiz)["cobertura"])

    def test_resumo_ausente(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        (raiz / "manual_tecnico" / "dados" / "resumos" / "03.txt").unlink()
        dados = painel(raiz)
        self.assertIn("03: resumo ausente dados/resumos/03.txt", textos(dados["validacao"]["erros"]))
        self.assertEqual(len(dados["modulos"]), 3)

    def test_critico_repetido_em_dois_modulos(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        resumo = raiz / "manual_tecnico" / "dados" / "resumos" / "01.txt"
        resumo.write_text(resumo.read_text(encoding="utf-8")
                          + "- Crítica | estorno pode ser  pedido duas vezes | app/Models/Usuario.php:1\n",
                          encoding="utf-8")
        dados = painel(raiz)
        self.assertEqual(len(dados["criticos"]), 1)
        self.assertEqual(dados["criticos"][0]["modulos"], ["01", "05"])
        self.assertEqual(dados["contagem"]["Crítica"], 2)

    def test_hash_suspeito(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        arq = raiz / "manual_tecnico" / "dados" / "modulos.json"
        manifesto = ler_json(arq)
        manifesto["modulos"][1]["analisado"]["backend"] = f"--output={self.tmp}/x"
        gravar_json(arq, manifesto)
        dados = painel(raiz)
        self.assertFalse((self.tmp / "x").exists())
        self.assertIn("analisado inválido no módulo 03", textos(dados["validacao"]["erros"]))
        self.assertIsNone({m["num"]: m for m in dados["modulos"]}["03"]["alteracoes"])
        codigo, out, _ = apoio.rodar(apoio.SCRIPT, raiz, "validar")
        self.assertIn("ERRO: analisado inválido no módulo 03", out)
        self.assertFalse((self.tmp / "x").exists())

    def test_commit_sumido(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        arq = raiz / "manual_tecnico" / "dados" / "modulos.json"
        manifesto = ler_json(arq)
        quarto = json.loads(json.dumps(manifesto["modulos"][0]))
        quarto.update({"num": "04", "arquivo": "04-sumido.html", "titulo": "Sumido"})
        quarto["analisado"]["backend"] = "deadbeefdeadbeef"
        manifesto["modulos"].insert(2, quarto)
        gravar_json(arq, manifesto)
        modulos = {m["num"]: m for m in painel(raiz)["modulos"]}
        self.assertIsNone(modulos["04"]["alteracoes"])
        self.assertFalse(modulos["04"]["desatualizado"])
        self.assertIn("commit de análise não encontrado", modulos["04"]["avisos"])
        self.assertEqual(modulos["05"]["alteracoes"], 4)
        self.assertEqual(modulos["01"]["alteracoes"], 0)

    def test_caminhos_fora_da_raiz(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        cfg_arq = raiz / "manual_tecnico" / "dados" / "config.json"
        gravar_json(cfg_arq, {"repositorios": {"app": ".", "fora": "../../fora", "abs": "/etc"},
                              "raizes_dominio": ["/etc/"], "metricas": [{"glob": "../*", "rotulo": "x"}]})
        man_arq = raiz / "manual_tecnico" / "dados" / "modulos.json"
        manifesto = ler_json(man_arq)
        manifesto["modulos"][0]["escopo"]["app"].append("../segredos/*")
        gravar_json(man_arq, manifesto)
        erros = textos(painel(raiz)["validacao"]["erros"])
        self.assertIn('repositório "fora" com caminho inválido: ../../fora', erros)
        self.assertIn('repositório "abs" com caminho inválido: /etc', erros)
        self.assertIn("raiz de domínio inválida: /etc/", erros)
        self.assertIn("métrica inválida: {'glob': '../*', 'rotulo': 'x'}", erros)
        self.assertIn("escopo inválido no módulo 01 (app): ../segredos/*", erros)

    def test_chave_na_pagina(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        chave = "AKIA" + "0123456789ABCDEF"
        pagina = raiz / "manual_tecnico" / "modulos" / "05-pagamentos.html"
        linhas = pagina.read_text(encoding="utf-8").splitlines()
        linhas.insert(4, f"<!-- {chave} -->")
        pagina.write_text("\n".join(linhas) + "\n", encoding="utf-8")
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "validar")
        self.assertEqual(codigo, 1)
        self.assertIn("ERRO: possível segredo (chave AWS) em manual_tecnico/modulos/05-pagamentos.html:5", out)
        self.assertNotIn(chave, out + err)
        dados = painel(raiz)
        erro = dados["validacao"]["erros"][0]
        self.assertTrue(erro["segredo"])
        self.assertEqual((erro["arquivo"], erro["linha"]), ("modulos/05-pagamentos.html", 5))
        self.assertNotIn(chave, json.dumps(dados))

    def test_segredo_do_config(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        cfg_arq = raiz / "manual_tecnico" / "dados" / "config.json"
        config = ler_json(cfg_arq)
        config["segredos"] = [{"regex": "tok_[A-Za-z0-9]{12}", "rotulo": "token interno"}]
        gravar_json(cfg_arq, config)
        valor = "tok_" + "abcdefABCDEF"
        resumo = raiz / "manual_tecnico" / "dados" / "resumos" / "01.txt"
        resumo.write_text(resumo.read_text(encoding="utf-8") + f"- Média | vaza {valor} | src/app/api/auth.py:1\n",
                          encoding="utf-8")
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "validar")
        self.assertIn("possível segredo (token interno) em manual_tecnico/dados/resumos/01.txt:11", out)
        self.assertNotIn(valor, out + err)
        dados = painel(raiz)
        self.assertNotIn(valor, json.dumps(dados))
        self.assertIn("vaza [segredo omitido]", json.dumps(dados, ensure_ascii=False))

    def test_chave_num_problema(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        chave = "AKIA" + "ZYXWVUTSRQPONMLK"
        resumo = raiz / "manual_tecnico" / "dados" / "resumos" / "05.txt"
        texto = resumo.read_text(encoding="utf-8").replace(
            "app/Services/PagamentoService.php:3", f"app/Services/PagamentoService.php:3 usa {chave}")
        resumo.write_text(texto.replace("pedido duas vezes", f"pedido duas vezes com {chave}"), encoding="utf-8")
        dados = painel(raiz)
        self.assertNotIn(chave, json.dumps(dados))
        critico = dados["criticos"][0]
        self.assertEqual(critico["txt"], "Estorno pode ser pedido duas vezes com [segredo omitido]")
        self.assertEqual(critico["evid"], "app/Services/PagamentoService.php:3 usa [segredo omitido]")

    def test_linha_longa_cortada(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        chave = "AKIA" + "0123456789ABCDEF"
        pagina = raiz / "manual_tecnico" / "modulos" / "01-usuarios.html"
        pagina.write_text(pagina.read_text(encoding="utf-8") + "x" * 10_000 + chave + "\n", encoding="utf-8")
        codigo, out, _ = apoio.rodar(apoio.SCRIPT, raiz, "validar")
        self.assertNotIn("possível segredo", out)


class Indice(Fixture):
    """2.8 e 2.9: índice atômico e tema próprio."""

    def test_indice_interrompido_mantem_o_anterior(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        indice = raiz / "manual_tecnico" / "index.html"
        indice.write_text("índice anterior\n", encoding="utf-8")
        manual = apoio.importar_manual()
        manual.configurar(raiz)

        def morre(*_args, **_kwargs):
            raise KeyboardInterrupt

        original = manual.os.replace
        manual.os.replace = morre
        try:
            with self.assertRaises(KeyboardInterrupt):
                manual.cmd_indice(None)
        finally:
            manual.os.replace = original
        self.assertEqual(indice.read_text(encoding="utf-8"), "índice anterior\n")
        self.assertEqual([p.name for p in indice.parent.iterdir() if p.name.endswith(".tmp")], [])

    def test_tema_proprio(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        assets = raiz / "manual_tecnico" / "assets"
        estilo = assets / "style.css"
        estilo.write_text(":root { --cor: #ff00aa; }\n", encoding="utf-8")
        antes = {p.name: p.read_bytes() for p in assets.iterdir()}
        for comando in (["indice"], ["validar"]):
            apoio.rodar(apoio.SCRIPT, raiz, *comando)
        depois = {p.name: p.read_bytes() for p in assets.iterdir()}
        self.assertEqual(antes, depois)
        indice = (raiz / "manual_tecnico" / "index.html").read_text(encoding="utf-8")
        self.assertIn("assets/style.css", indice)



class TemaNeutro(Fixture):
    """3.1: os assets de um manual novo."""

    NOVO = apoio.SKILL / "assets" / "novo"

    def classes_do_css(self) -> set[str]:
        css = (self.NOVO / "style.css").read_text(encoding="utf-8")
        return set(re.findall(r"\.([a-zA-Z][a-zA-Z0-9_-]*)", re.sub(r"/\*.*?\*/", "", css, flags=re.S)))

    def test_classes_dos_templates_existem_no_css(self) -> None:
        definidas = self.classes_do_css()
        fontes = [(self.NOVO / nome).read_text(encoding="utf-8")
                  for nome in ("_template_modulo.html", "_template_benchmark.html", "_template_indice.html")]
        fontes.append(apoio.SCRIPT.read_text(encoding="utf-8"))  # o HTML que o indice gera
        usadas = set()
        for fonte in fontes:
            for atributo in re.findall(r'class="([^"{}]*)"', fonte):
                usadas.update(atributo.split())
        usadas.discard("")
        self.assertEqual(sorted(usadas - definidas), [])

    def test_classes_do_prompt_existem_no_css(self) -> None:
        prompt = (apoio.SKILL / "references" / "prompt-modulo.md").read_text(encoding="utf-8")
        linha = next(l for l in prompt.splitlines() if l.startswith("Leia {{RAIZ}}"))
        citadas = {"card", "grid", "callout", "why", "ok", "bad", "warn", "table-wrap", "ok-list", "bad-list", "sev",
                   "sev-critica", "sev-alta", "sev-media", "sev-baixa", "tag", "mermaid"}
        for classe in citadas:
            self.assertIn(classe, linha)
        self.assertEqual(sorted(citadas - self.classes_do_css()), [])

    def test_sem_recurso_externo(self) -> None:
        for arquivo in self.NOVO.iterdir():
            texto = arquivo.read_text(encoding="utf-8")
            with self.subTest(arquivo=arquivo.name):
                self.assertNotIn("@import", texto)
                self.assertIsNone(re.search(r"url\(\s*['\"]?https?:", texto))
                externos = re.findall(r'(?:src|href)="(https?://[^"]+)"', texto)
                self.assertTrue(all("mermaid" in url for url in externos), externos)

    def test_indice_de_projeto_com_config(self) -> None:
        raiz = apoio.construir_py(self.tmp)
        dados = raiz / "manual_tecnico" / "dados"
        (dados / "consolidado.html").write_text('<h3 id="imediato">Ação imediata</h3>\n', encoding="utf-8")
        (dados / "resumos" / "02.txt").write_text(
            "MODULO: 02 · Jobs\nARQUIVO: 02-jobs.html\nDESCRICAO: Filas.\nSUBMODULOS: fila\nPROBLEMAS:\n"
            "- Média | Sem retentativa | src/app/jobs/fila.py:2\n", encoding="utf-8")
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "indice")
        self.assertEqual(codigo, 0, err)
        indice = (raiz / "manual_tecnico" / "index.html").read_text(encoding="utf-8")
        self.assertIn("<title>Manual Técnico · py</title>", indice)
        self.assertIn("6 arquivos Python", indice)
        self.assertIn("app <code>", indice)
        for proibido in ("Core Platform", "Laravel", "corePlatform", "OceanBlue"):
            self.assertNotIn(proibido, indice)

    def test_template_do_indice_do_projeto(self) -> None:
        raiz = apoio.construir_core(self.tmp)
        proprio = raiz / "manual_tecnico" / "assets" / "_template_indice.html"
        proprio.write_text("<p>{{NMOD}} módulos de {{PROJETO}}</p>\n", encoding="utf-8")
        codigo, _, err = apoio.rodar(apoio.SCRIPT, raiz, "indice")
        self.assertEqual(codigo, 0, err)
        self.assertEqual((raiz / "manual_tecnico" / "index.html").read_text(encoding="utf-8"),
                         "<p>3 módulos de backend</p>\n")



class ManualNovo(Fixture):
    """3.2: o estado em que o modo criar deixa o manual (configuração, assets e índice, sem páginas)."""

    def montar(self) -> Path:
        raiz = self.tmp / "novo"
        (raiz / "src" / "app").mkdir(parents=True)
        (raiz / "src" / "app" / "main.py").write_text("print('oi')\n", encoding="utf-8")
        apoio.iniciar(raiz)
        apoio.commit(raiz, "base", "2026-12-01T10:00:00+00:00")
        dados = raiz / "manual_tecnico" / "dados"
        dados.mkdir(parents=True)
        gravar_json(dados / "config.json", {"repositorios": {"app": "."}, "raizes_dominio": ["src/"]})
        gravar_json(dados / "modulos.json", {"versao": 1, "repositorios": {"app": "."}, "modulos": [
            {"num": "01", "arquivo": "01-app.html", "titulo": "Aplicação", "escopo": {"app": ["src/app/*"]}}]})
        (dados / "consolidado.html").write_text('<p class="meta">Ainda sem análise.</p>\n', encoding="utf-8")
        assets = raiz / "manual_tecnico" / "assets"
        assets.mkdir()
        for arquivo in (apoio.SKILL / "assets" / "novo").iterdir():
            (assets / arquivo.name).write_bytes(arquivo.read_bytes())
        return raiz

    def test_criar_nao_gera_paginas(self) -> None:
        raiz = self.montar()
        codigo, out, err = apoio.rodar(apoio.SCRIPT, raiz, "indice")
        self.assertEqual(codigo, 0, err)
        indice = (raiz / "manual_tecnico" / "index.html").read_text(encoding="utf-8")
        self.assertIn("ainda não analisado", indice)
        self.assertIn("(nenhum módulo analisado ainda)", indice)
        self.assertNotIn('href="modulos/01-app.html"', indice)
        self.assertFalse((raiz / "manual_tecnico" / "modulos").exists())
        codigo, out, _ = apoio.rodar(apoio.SCRIPT, raiz, "validar")
        self.assertEqual(codigo, 0, out)
        self.assertIn("aviso: 01: ainda não analisado (atualizar 01 gera a página)", out)
        dados = painel(raiz)
        self.assertEqual(dados["validacao"]["erros"], [])
        modulo = dados["modulos"][0]
        self.assertEqual((modulo["pendente"], modulo["analisado"], modulo["desatualizado"]), (True, False, False))



class SkillGenerica(unittest.TestCase):
    """3.3: a skill não cita o corePlatform; o que é dele fica nos padrões do script e no template legado."""

    PROIBIDO = re.compile(r"corePlatform|coreFrontend|OceanBlue|guard-destructive|\.claude/skills", re.I)

    def test_sem_texto_do_coreplatform(self) -> None:
        achados = []
        for arquivo in sorted(apoio.SKILL.rglob("*")):
            relativo = arquivo.relative_to(apoio.SKILL)
            if (not arquivo.is_file() or relativo.parts[0] == "tests" or "__pycache__" in relativo.parts
                    or relativo.parts[:2] == ("assets", "legado")):
                continue
            for n, linha in enumerate(arquivo.read_text(encoding="utf-8").splitlines(), 1):
                if self.PROIBIDO.search(linha):
                    achados.append((str(relativo), n, linha.strip()))
        fora_do_padrao = [a for a in achados if a[0] != "scripts/manual.py" or "PADRAO_COREPLATFORM" not in a[2]
                          and not a[2].startswith("#")]
        self.assertEqual(fora_do_padrao, [])

    def test_benchmark_noutro_projeto(self) -> None:
        skill = (apoio.SKILL / "SKILL.md").read_text(encoding="utf-8")
        secao = skill.split("## Modo `benchmark`", 1)[1].split("\n## ", 1)[0]
        self.assertIn("`openspec/changes/` e `openspec/changes/archive/` de cada repositório do `config.json`", secao)
        self.assertIn("Não procure fora desses repositórios", secao)

    def test_seis_modos(self) -> None:
        skill = (apoio.SKILL / "SKILL.md").read_text(encoding="utf-8")
        for modo in ("status", "atualizar", "indice", "novo-modulo", "benchmark", "criar"):
            self.assertIn(f"## Modo `{modo}`", skill)
        self.assertIn("[status | atualizar <NN...|alterados|todos> | indice | novo-modulo <nome> | benchmark <change> | criar]",
                      skill)


if __name__ == "__main__":
    unittest.main()
