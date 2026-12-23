"""Testes do qualidade.py do plugin. Rode com:

    python3 -m unittest discover mods/ec-studio/skills/qualidade/tests

A primeira linha da docstring de cada teste que cobre um cenário da spec
test-management (change testing-tab) é o nome dele: a conferência da change
procura esses nomes aqui.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from unittest import mock
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / "scripts"))

import qualidade as q  # noqa: E402

SAIDAS = AQUI / "fixtures" / "saidas"
RAIZ_FIXTURE = Path("/projeto")


def saida(nome: str) -> str:
    return (SAIDAS / nome).read_text(encoding="utf-8")


def execucao(tipo: str, testes: list[tuple[str, str, str]] | list[dict], carimbo: str, **mais) -> dict:
    lista = [
        t if isinstance(t, dict) else {"arquivo": t[0], "nome": t[1], "id": t[1], "estado": t[2], "ms": 1.0, "mensagem": ""}
        for t in testes
    ]
    return {"carimbo": carimbo, "runner": "pest", "tipo": tipo, "comando": ["vendor/bin/pest"], "duracao_ms": 10, "saida": 0,
            "tempo_esgotado": False, "saida_inicio": "", "sem_resultado": False, "aviso": None, "testes": lista, "cobertura": None, **mais}


class Raiz(unittest.TestCase):
    """Uma raiz de projeto temporária por teste."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.raiz = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def arquivo(self, relativo: str, texto: str = "") -> Path:
        caminho = self.raiz / relativo
        caminho.parent.mkdir(parents=True, exist_ok=True)
        caminho.write_text(texto, encoding="utf-8")
        return caminho

    def config(self, **campos) -> bytes:
        base = {"runner": "pest", **q.RUNNERS["pest"]}
        base.update(campos)
        texto = json.dumps(base, ensure_ascii=False, indent=2) + "\n"
        self.arquivo("qualidade/config.json", texto)
        return texto.encode("utf-8")

    def gravar(self, *execucoes: dict) -> None:
        for e in execucoes:
            q.gravar_execucao(self.raiz, dict(e))

    def runner_falso(self, junit: str, codigo: int = 0) -> None:
        """Um runner que grava `junit` no caminho que vem depois de --log-junit e sai com `codigo`."""
        self.arquivo(
            "falso.py",
            "import sys, pathlib\n"
            "args = sys.argv[1:]\n"
            "if '--log-junit' in args:\n"
            "    alvo = pathlib.Path(args[args.index('--log-junit') + 1])\n"
            "    alvo.parent.mkdir(parents=True, exist_ok=True)\n"
            f"    alvo.write_text({junit!r})\n"
            "print('rodou', ' '.join(args))\n"
            f"sys.exit({codigo})\n",
        )
        self.config(comando=[sys.executable, "falso.py"], comando_cobertura=[sys.executable, "falso.py"])


JUNIT_42 = (
    '<testsuites><testsuite name="Feature" file="tests/Feature/LoginTest.php">'
    + "".join(f'<testcase name="passa {i}" file="tests/Feature/LoginTest.php::passa {i}" time="0.01"/>' for i in range(40))
    + '<testcase name="login com senha errada" file="tests/Feature/LoginTest.php::login com senha errada" time="0.02">'
    + "<failure>Failed asserting that 4 is identical to 5.</failure></testcase>"
    + '<testcase name="outra falha" file="tests/Feature/LoginTest.php::outra falha" time="0.02"><failure>x</failure></testcase>'
    + "</testsuite></testsuites>"
)


# ── Detecção e config ────────────────────────────────────────────────────────


class Deteccao(Raiz):
    def test_projeto_laravel_com_pest(self) -> None:
        """Projeto Laravel com Pest: grava o config e o .gitignore, e devolve o hash do que gravou."""
        self.arquivo("vendor/bin/pest")
        feito = q.cmd_detectar(self.raiz, gravar=True)
        self.assertEqual(feito["runner"], "pest")
        self.assertTrue(feito["gravado"])
        self.assertEqual(json.loads((self.raiz / "qualidade/config.json").read_text())["runner"], "pest")
        self.assertEqual((self.raiz / "qualidade/.gitignore").read_text(), "tmp/\n")
        self.assertEqual(feito["hash"], q.hash_de((self.raiz / "qualidade/config.json").read_bytes()))

    def test_mod_do_claude_code(self) -> None:
        """Mod do Claude Code: com plugin.json e vendor/bin/pest, o runner é claude-plugin."""
        self.arquivo(".claude-plugin/plugin.json", "{}")
        self.arquivo("vendor/bin/pest")
        self.assertEqual(q.cmd_detectar(self.raiz, gravar=False)["runner"], "claude-plugin")

    def test_nada_detectado(self) -> None:
        """Nada detectado: nenhum arquivo é gravado."""
        feito = q.cmd_detectar(self.raiz, gravar=True)
        self.assertIsNone(feito["runner"])
        self.assertFalse((self.raiz / "qualidade").exists())

    def test_ordem_dos_marcadores(self) -> None:
        casos = [
            ({"vendor/bin/phpunit": ""}, "phpunit"),
            ({"package.json": '{"devDependencies": {"vitest": "1"}}'}, "vitest"),
            ({"package.json": '{"devDependencies": {"jest": "29"}}'}, "jest"),
            ({"pyproject.toml": "[tool.pytest.ini_options]\n"}, "pytest"),
            ({"requirements-dev.txt": "pytest==8\n"}, "pytest"),
            ({"go.mod": "module x\n"}, "go"),
            ({"Cargo.toml": "[package]\n"}, "cargo"),
            ({"go.mod": "module x\n", "Cargo.toml": "[package]\n"}, "go"),
            ({"vendor/bin/pest": "", "vendor/bin/phpunit": ""}, "pest"),
        ]
        for arquivos, esperado in casos:
            with self.subTest(esperado=esperado), tempfile.TemporaryDirectory() as outra:
                for nome, texto in arquivos.items():
                    caminho = Path(outra) / nome
                    caminho.parent.mkdir(parents=True, exist_ok=True)
                    caminho.write_text(texto)
                self.assertEqual(q.detectar_runner(Path(outra)), esperado)

    def test_config_existente_nao_e_regravado(self) -> None:
        self.arquivo("vendor/bin/pest")
        self.arquivo("qualidade/config.json", '{"comando": ["x"], "formato": "junit"}')
        feito = q.cmd_detectar(self.raiz, gravar=True)
        self.assertFalse(feito["gravado"])
        self.assertEqual((self.raiz / "qualidade/config.json").read_text(), '{"comando": ["x"], "formato": "junit"}')


class Config(Raiz):
    def test_comando_ajustado_a_mao(self) -> None:
        """Comando ajustado à mão: o argv é a concatenação, com {res} trocado."""
        self.config(comando=["vendor/bin/pest", "--parallel"])
        config, _ = q.ler_config(self.raiz)
        self.assertEqual(
            q.montar_argv(config, "todos", None, []),
            ["vendor/bin/pest", "--parallel", "--log-junit", "qualidade/tmp/resultado.xml"],
        )

    def test_config_invalido(self) -> None:
        """Config inválido: a aba mostra o erro, e nada roda."""
        self.arquivo("qualidade/config.json", "{ não é json")
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertTrue(feito["erro"].startswith("qualidade/config.json inválido: "))
        self.assertFalse((self.raiz / "qualidade/execucoes").exists())
        self.assertIsNotNone(q.cmd_painel(self.raiz)["config_erro"])

    def test_config_sem_comando_ou_formato(self) -> None:
        for campos in ({"formato": "junit"}, {"comando": ["x"]}, {"comando": ["x"], "formato": "tap"}):
            with self.subTest(campos=campos):
                self.arquivo("qualidade/config.json", json.dumps(campos))
                self.assertIn("inválido", q.cmd_rodar(self.raiz, "todos", None, None)["erro"])

    def test_so_argv_nao_roda(self) -> None:
        conteudo = self.config(comando=["vendor/bin/pest", "--parallel"])
        feito = q.cmd_rodar(self.raiz, "todos", None, None, so_argv=True)
        self.assertEqual(feito, {"argv": ["vendor/bin/pest", "--parallel", "--log-junit", "qualidade/tmp/resultado.xml"], "hash": q.hash_de(conteudo), "aviso": None})
        self.assertFalse((self.raiz / "qualidade/execucoes").exists())
        self.assertFalse((self.raiz / "qualidade/tmp").exists())

    def test_config_mudou_depois_da_confirmacao(self) -> None:
        """Config mudou depois da confirmação: o hash não bate e nada roda."""
        aprovado = q.hash_de(self.config())
        self.config(comando=["outro"])
        feito = q.cmd_rodar(self.raiz, "todos", None, aprovado)
        self.assertEqual(feito["erro"], "o config mudou desde a confirmação")
        self.assertFalse((self.raiz / "qualidade/execucoes").exists())

    def test_cobertura_em_pasta_para_json_summary(self) -> None:
        config = {"runner": "vitest", **q.RUNNERS["vitest"]}
        self.assertIn("--coverage.reportsDirectory=qualidade/tmp/cov", q.montar_argv(config, "cobertura", None, []))


# ── Argv dos filtros ─────────────────────────────────────────────────────────


class Filtros(unittest.TestCase):
    def config(self, runner: str) -> dict:
        return {"runner": runner, **q.RUNNERS[runner]}

    def test_rodar_o_arquivo_do_cursor(self) -> None:
        """Rodar o arquivo do cursor: o caminho entra no fim do argv."""
        argv = q.montar_argv(self.config("pest"), "arquivo", "tests/Feature/LoginTest.php", [])
        self.assertEqual(argv[-1], "tests/Feature/LoginTest.php")
        go = q.montar_argv(self.config("go"), "arquivo", "calc", [])
        self.assertEqual(go, ["go", "test", "-json", "./calc"])

    def test_so_os_que_falharam(self) -> None:
        """Só os que falharam: cada nome escapado, sem virar expressão regular."""
        falhas = [{"nome": "it login (regex [x]+)", "id": "it login (regex [x]+)"}, {"nome": "outro", "id": "outro"}]
        pest = q.montar_argv(self.config("pest"), "falhados", None, falhas)
        self.assertEqual(pest[-1], r"--filter=it\ login\ \(regex\ \[x\]\+\)|outro")
        vitest = q.montar_argv(self.config("vitest"), "falhados", None, falhas)
        self.assertEqual(vitest[-2:], ["-t", r"it\ login\ \(regex\ \[x\]\+\)|outro"])
        pytest = q.montar_argv(self.config("pytest"), "falhados", None, [{"nome": "t", "id": "tests/a.py::T::t"}])
        self.assertEqual(pytest[-1], "tests/a.py::T::t")
        go = q.montar_argv(self.config("go"), "falhados", None, [{"nome": "TestA/sub", "id": "TestA/sub"}, {"nome": "TestB", "id": "TestB"}])
        self.assertEqual(go[-2:], ["-run", "^(TestA|TestB)$"])

    def test_runner_que_so_roda_tudo_argv(self) -> None:
        config = self.config("claude-plugin")
        self.assertEqual(q.montar_argv(config, "falhados", None, [{"nome": "x", "id": "x"}]), ["claude", "plugin", "test"])


# ── Leitura dos formatos reais ───────────────────────────────────────────────


class Formatos(unittest.TestCase):
    def test_junit_do_pest(self) -> None:
        testes = q.ler_junit(saida("pest-junit.xml"), RAIZ_FIXTURE, "pest")
        por_nome = {t["nome"]: t for t in testes}
        falha = por_nome["it login com senha errada (regex [x]+)"]
        self.assertEqual(falha["arquivo"], "tests/Feature/LoginTest.php")
        self.assertEqual(falha["estado"], "falhou")
        self.assertTrue(falha["mensagem"].startswith("Failed asserting that 4 is identical to 5."))
        self.assertEqual(por_nome["it pulado por enquanto"]["estado"], "pulado")
        self.assertEqual(por_nome["soma simples"]["arquivo"], "tests/Unit/CalcTest.php")
        self.assertEqual(len(testes), 4)

    def test_junit_do_vitest(self) -> None:
        testes = q.ler_junit(saida("vitest-junit.xml"), RAIZ_FIXTURE, "vitest")
        self.assertEqual(len(testes), 45)
        falhas = [t for t in testes if t["estado"] == "falhou"]
        self.assertEqual(len(falhas), 1)
        self.assertEqual(falhas[0]["arquivo"], "e2e/extension.spec.ts")
        self.assertIn("Playwright Test did not expect", falhas[0]["mensagem"])
        self.assertTrue(all(" > " not in t["id"] for t in testes))

    def test_junit_do_pytest(self) -> None:
        with tempfile.TemporaryDirectory() as raiz:
            (Path(raiz) / "tests").mkdir()
            (Path(raiz) / "tests/test_calc.py").write_text("")
            testes = q.ler_junit(saida("pytest-junit.xml"), Path(raiz), "pytest")
        por_nome = {t["nome"]: t for t in testes}
        self.assertEqual(por_nome["test_soma_falha"]["estado"], "falhou")
        self.assertIn("assert 4 == 5", por_nome["test_soma_falha"]["mensagem"])
        self.assertEqual(por_nome["test_pulado"]["estado"], "pulado")
        self.assertEqual(por_nome["test_dentro_da_classe"]["arquivo"], "tests/test_calc.py")
        self.assertEqual(por_nome["test_dentro_da_classe"]["id"], "tests/test_calc.py::TestGrupo::test_dentro_da_classe")

    def test_json_do_jest(self) -> None:
        testes = q.ler_jest(saida("jest.json"), RAIZ_FIXTURE)
        self.assertEqual(len(testes), 20)
        falha = next(t for t in testes if t["estado"] == "falhou")
        self.assertEqual(falha["arquivo"], "src/__tests__/modulo1.test.ts")
        self.assertEqual(falha["nome"], "grupo 1 caso 1")
        self.assertEqual(falha["titulo"], "caso 1")
        self.assertIn("Expected: 3", falha["mensagem"])

    def test_json_do_go(self) -> None:
        with tempfile.TemporaryDirectory() as raiz:
            (Path(raiz) / "go.mod").write_text("module exemplo.local/calc\n")
            testes = q.ler_go(saida("go-test.json"), Path(raiz))
        por_nome = {t["nome"]: t for t in testes}
        self.assertEqual(set(por_nome), {"TestSoma", "TestDivideFalha", "TestPulado"})
        self.assertEqual(por_nome["TestDivideFalha"]["estado"], "falhou")
        self.assertIn("esperava 3, veio 2", por_nome["TestDivideFalha"]["mensagem"])
        self.assertEqual(por_nome["TestPulado"]["estado"], "pulado")
        self.assertEqual(por_nome["TestSoma"]["arquivo"], "calc")

    def test_texto_do_claude_plugin_test(self) -> None:
        testes = q.ler_bun(saida("claude-plugin.txt"))
        self.assertEqual([(t["arquivo"], t["estado"]) for t in testes], [("tests/a.test.ts", "passou"), ("tests/a.test.ts", "falhou"), ("tests/b.test.ts", "passou")])
        falha = testes[1]
        self.assertEqual(falha["nome"], "divisão falha: dois por dois")
        self.assertEqual(falha["ms"], 0.78)
        self.assertIn("Expected: 3", falha["mensagem"])
        self.assertIn("Received: 2", falha["mensagem"])

    def test_texto_do_claude_plugin_arquivo_que_nao_carregou(self) -> None:
        texto = "tests/a.test.ts:\n(fail) the file did not load\n  Export named 'x' not found.\n\n 0 pass\n 1 fail\n"
        testes = q.ler_bun(texto)
        self.assertEqual(len(testes), 1)
        self.assertIsNone(testes[0]["ms"])
        self.assertEqual(testes[0]["mensagem"], "Export named 'x' not found.")

    def test_clover(self) -> None:
        lida = q.ler_clover(saida("pest-clover.xml"), RAIZ_FIXTURE)
        self.assertEqual(lida["total"], 50.0)
        self.assertEqual(lida["arquivos"], [{"arquivo": "app/Calc.php", "pct": 50.0, "sem_cobertura": [[13, 13]]}])

    def test_json_summary(self) -> None:
        lida = q.ler_json_summary(saida("jest-coverage-summary.json"), RAIZ_FIXTURE)
        self.assertEqual(lida["total"], 0.0)
        self.assertEqual([a["arquivo"] for a in lida["arquivos"]], ["src/arquivo1.ts", "src/arquivo2.ts", "src/arquivo3.ts"])

    def test_pytest_cov(self) -> None:
        lida = q.ler_pytest_cov(saida("pytest-cov.json"), RAIZ_FIXTURE)
        self.assertEqual(lida["total"], 87.5)
        calc = next(a for a in lida["arquivos"] if a["arquivo"] == "app/calc.py")
        self.assertEqual(calc, {"arquivo": "app/calc.py", "pct": 75.0, "sem_cobertura": [[5, 5]]})

    def test_go_cover(self) -> None:
        with tempfile.TemporaryDirectory() as raiz:
            (Path(raiz) / "go.mod").write_text("module exemplo.local/calc\n")
            lida = q.ler_go_cover(saida("go.cover"), Path(raiz))
        self.assertEqual(lida["total"], 60.0)
        self.assertEqual(lida["arquivos"], [{"arquivo": "calc/calc.go", "pct": 60.0, "sem_cobertura": [[7, 8], [12, 12]]}])

    def test_arredondamento_meio_para_cima(self) -> None:
        self.assertEqual(q.arredondar(72.55), 72.6)
        self.assertEqual(q.arredondar(72.549), 72.5)


# ── Execução ─────────────────────────────────────────────────────────────────


class Execucao(Raiz):
    def test_suite_com_falha(self) -> None:
        """Suíte com falha: 40 passaram e 2 falharam, com os arquivos e as mensagens."""
        self.runner_falso(JUNIT_42, codigo=1)
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertNotIn("erro", feito)
        resumo = q.cmd_painel(self.raiz)["ultima"]
        self.assertEqual(resumo["contagem"], {"passou": 40, "falhou": 2, "pulado": 0})
        self.assertEqual(feito["saida"], 1)
        self.assertFalse(feito["sem_resultado"])

    def test_comando_quebrado(self) -> None:
        """Comando quebrado: sai com 255 sem resultado, e as primeiras linhas da saída ficam."""
        self.arquivo("quebra.py", "import sys\nfor i in range(60):\n    print('linha', i)\nsys.exit(255)\n")
        self.config(comando=[sys.executable, "quebra.py"])
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertEqual(feito["saida"], 255)
        self.assertTrue(feito["sem_resultado"])
        self.assertEqual(len(feito["saida_inicio"].splitlines()), q.MAX_LINHAS_SAIDA)

    def test_comando_que_nao_existe(self) -> None:
        self.config(comando=["nao-existe-este-runner"])
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertEqual(feito["saida"], 127)
        self.assertIn("comando não encontrado", feito["saida_inicio"])

    def test_x_sem_falhas(self) -> None:
        """x sem falhas: nada roda."""
        self.config()
        self.gravar(execucao("todos", [("a", "t", "passou")], "2026-01-01T00-00-00-000"))
        feito = q.cmd_rodar(self.raiz, "falhados", None, None)
        self.assertEqual(feito["erro"], "nenhum teste falhou na última execução")

    def test_so_os_que_falharam_le_a_execucao_mais_recente(self) -> None:
        self.runner_falso(JUNIT_42)
        self.gravar(
            execucao("todos", [("a", "velha", "falhou")], "2026-01-01T00-00-00-000"),
            execucao("arquivo", [("a", "nova", "falhou"), ("a", "boa", "passou")], "2026-01-02T00-00-00-000"),
        )
        feito = q.cmd_rodar(self.raiz, "falhados", None, None)
        self.assertEqual(feito["comando"][-1], "--filter=nova")

    def test_runner_que_so_roda_tudo(self) -> None:
        """Runner que só roda tudo: a e x no claude-plugin rodam a suíte, com o aviso."""
        self.arquivo("bun.py", "print('tests/a.test.ts:')\nprint('(pass) um [1.00ms]')\n")
        self.config(runner="claude-plugin", formato="bun-texto", comando=[sys.executable, "bun.py"], args_resultado=[], comando_cobertura=None)
        feito = q.cmd_rodar(self.raiz, "arquivo", "tests/a.test.ts", None)
        self.assertEqual(feito["aviso"], "o claude plugin test roda a suíte inteira")
        self.assertEqual(feito["comando"], [sys.executable, "bun.py"])
        self.assertEqual(feito["testes"][0]["nome"], "um")

    def test_execucao_de_outra_sessao(self) -> None:
        """Execução de outra sessão: a trava viva impede outra execução."""
        self.config()
        self.arquivo("qualidade/tmp/rodando.lock", json.dumps({"pid": os.getpid(), "argv": ["x"], "desde": 1}))
        self.assertEqual(q.cmd_rodar(self.raiz, "todos", None, None)["erro"], "outra execução em andamento neste projeto")
        self.assertEqual(q.cmd_painel(self.raiz)["rodando"]["argv"], ["x"])

    def test_trava_velha_e_descartada(self) -> None:
        self.runner_falso(JUNIT_42)
        self.arquivo("qualidade/tmp/rodando.lock", json.dumps({"pid": 2**22 + 12345, "argv": ["x"], "desde": 1}))
        self.assertIsNone(q.cmd_painel(self.raiz)["rodando"])
        self.assertNotIn("erro", q.cmd_rodar(self.raiz, "todos", None, None))
        self.assertFalse((self.raiz / "qualidade/tmp/rodando.lock").exists())

    def test_tempo_esgotado(self) -> None:
        """Tempo esgotado: o grupo de processos é encerrado e a execução fica gravada."""
        self.arquivo(
            "lento.py",
            "import subprocess, sys, time\n"
            "subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
            "print('começou', flush=True)\n"
            "time.sleep(60)\n",
        )
        self.config(comando=[sys.executable, "lento.py"])
        limite, espera = q.LIMITE_S, q.ESPERA_TERM_S
        q.LIMITE_S, q.ESPERA_TERM_S = 1.0, 1.0
        try:
            comeco = time.monotonic()
            feito = q.cmd_rodar(self.raiz, "todos", None, None)
        finally:
            q.LIMITE_S, q.ESPERA_TERM_S = limite, espera
        self.assertLess(time.monotonic() - comeco, 10)
        self.assertTrue(feito["tempo_esgotado"])
        self.assertIn("começou", feito["saida_inicio"])
        self.assertEqual(len(list((self.raiz / "qualidade/execucoes").glob("*.json"))), 1)
        self.assertFalse((self.raiz / "qualidade/tmp/rodando.lock").exists())

    def test_mensagem_e_saida_cortadas(self) -> None:
        grande = "x" * (q.MAX_MENSAGEM + 500)
        self.runner_falso(f'<testsuites><testcase name="t" file="a.php"><failure>{grande}</failure></testcase></testsuites>')
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertEqual(len(feito["testes"][0]["mensagem"]), q.MAX_MENSAGEM)

    def test_gitignore_recriado(self) -> None:
        self.runner_falso(JUNIT_42)
        q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertEqual((self.raiz / "qualidade/.gitignore").read_text(), "tmp/\n")

    def test_resultado_antigo_nao_e_relido(self) -> None:
        self.arquivo("qualidade/tmp/resultado.xml", JUNIT_42)
        self.arquivo("nada.py", "pass\n")
        self.config(comando=[sys.executable, "nada.py"])
        self.assertTrue(q.cmd_rodar(self.raiz, "todos", None, None)["sem_resultado"])


# ── Cobertura ────────────────────────────────────────────────────────────────


def com_cobertura(total: float | None, carimbo: str, comando: list[str] | None = None, runner: str = "pest", dica: str | None = None) -> dict:
    cob = {"total": total, "dica": dica, "arquivos": [{"arquivo": "app/b.php", "pct": 10.0}, {"arquivo": "app/a.php", "pct": 90.0}]}
    return execucao("cobertura", [], carimbo, cobertura=cob, comando=comando or ["vendor/bin/pest", "--coverage-clover", "x"], runner=runner)


class Cobertura(Raiz):
    def test_cobertura_com_historico(self) -> None:
        """Cobertura com histórico: 71,4% antes e 72,6% agora dá +1,2 pp."""
        self.gravar(com_cobertura(71.4, "2026-01-01T00-00-00-000"), com_cobertura(72.6, "2026-01-02T00-00-00-000"))
        cob = q.cmd_painel(self.raiz)["cobertura"]
        self.assertEqual((cob["total"], cob["diferenca_pp"], cob["comparavel"]), (72.6, 1.2, True))

    def test_comando_de_cobertura_mudou(self) -> None:
        """Comando de cobertura mudou: sem comparação."""
        self.gravar(com_cobertura(71.4, "2026-01-01T00-00-00-000"), com_cobertura(72.6, "2026-01-02T00-00-00-000", comando=["outro"]))
        cob = q.cmd_painel(self.raiz)["cobertura"]
        self.assertEqual((cob["diferenca_pp"], cob["comparavel"]), (None, False))

    def test_sem_ferramenta_de_cobertura(self) -> None:
        """Sem ferramenta de cobertura: a dica de cada runner, a partir da saída real."""
        self.assertEqual(q.dica_cobertura("pest", saida("pest-sem-driver.txt")), "cobertura indisponível: instale xdebug ou pcov")
        self.assertEqual(q.dica_cobertura("vitest", saida("vitest-sem-cobertura.txt")), "cobertura indisponível: instale @vitest/coverage-v8")
        self.assertEqual(q.dica_cobertura("pytest", saida("pytest-sem-cov.txt")), "cobertura indisponível: instale pytest-cov")

    def test_runner_sem_cobertura(self) -> None:
        """Runner sem cobertura: c não roda no claude-plugin, nem num config sem comando_cobertura."""
        self.config(runner="claude-plugin", formato="bun-texto", comando=["claude"], comando_cobertura=None)
        self.assertEqual(q.cmd_rodar(self.raiz, "cobertura", None, None)["erro"], "cobertura indisponível: o claude plugin test não mede cobertura")
        self.config(comando_cobertura=None)
        self.assertEqual(q.cmd_rodar(self.raiz, "cobertura", None, None)["erro"], "o config não tem comando_cobertura")

    def test_causa_desconhecida(self) -> None:
        """Causa desconhecida: o comando não gravou a cobertura, e o começo da saída fica."""
        self.runner_falso(JUNIT_42)
        feito = q.cmd_rodar(self.raiz, "cobertura", None, None)
        self.assertEqual(feito["cobertura"]["dica"], "o comando não gravou a cobertura")
        cob = q.cmd_painel(self.raiz)["cobertura"]
        self.assertIsNone(cob["total"])
        self.assertIn("rodou", cob["saida_inicio"])
        self.assertEqual(q.cmd_painel(self.raiz)["ultima"]["contagem"]["passou"], 40)

    def test_arquivos_do_menos_coberto(self) -> None:
        config = {"runner": "pest", **q.RUNNERS["pest"]}
        (self.raiz / "qualidade/tmp").mkdir(parents=True)
        (self.raiz / "qualidade/tmp/cobertura.xml").write_text(
            '<coverage><project><file name="b.php"><metrics statements="10" coveredstatements="9"/></file>'
            '<file name="a.php"><metrics statements="10" coveredstatements="1"/></file><metrics statements="20" coveredstatements="10"/></project></coverage>'
        )
        lida = q.ler_cobertura(config, self.raiz)
        self.assertEqual([a["arquivo"] for a in lida["arquivos"]], ["a.php", "b.php"])


# ── Lentos e instáveis ───────────────────────────────────────────────────────


class Lentos(Raiz):
    def test_os_mais_lentos(self) -> None:
        """Os mais lentos: o de 4,2 s vem primeiro, e só da última execução todos."""
        testes = [{"arquivo": "a", "nome": f"t{i}", "id": f"t{i}", "estado": "passou", "ms": 100.0 + i, "mensagem": ""} for i in range(12)]
        testes.append({"arquivo": "a", "nome": "lento", "id": "lento", "estado": "passou", "ms": 4200.0, "mensagem": ""})
        self.gravar(execucao("todos", testes, "2026-01-01T00-00-00-000"), execucao("cobertura", [("a", "x", "passou")], "2026-01-02T00-00-00-000"))
        lentos = q.cmd_painel(self.raiz)["lentos"]
        self.assertEqual(len(lentos), 10)
        self.assertEqual(lentos[0], {"arquivo": "a", "nome": "lento", "ms": 4200.0})

    def test_sem_execucao_completa(self) -> None:
        """Sem execução completa: só a e x no histórico."""
        self.gravar(execucao("arquivo", [("a", "t", "passou")], "2026-01-01T00-00-00-000"), execucao("falhados", [("a", "t", "falhou")], "2026-01-02T00-00-00-000"))
        painel = q.cmd_painel(self.raiz)
        self.assertIsNone(painel["lentos"])
        self.assertIsNotNone(painel["ultima"])

    def historico(self, estados: str, tipo: str = "todos") -> None:
        for i, e in enumerate(estados):
            estado = {"p": "passou", "f": "falhou", "s": "pulado"}[e]
            self.gravar(execucao(tipo, [("tests/a", "envia o e-mail", estado)], f"2026-01-{i + 1:02d}T00-00-00-000"))

    def test_teste_que_alterna(self) -> None:
        """Teste que alterna: 7 passaram e 3 falharam, espalhadas."""
        self.historico("ppfppfppfp")
        self.assertEqual(q.cmd_painel(self.raiz)["instaveis"], [{"arquivo": "tests/a", "nome": "envia o e-mail", "passou": 7, "falhou": 3}])

    def test_teste_sempre_quebrado_nao_e_instavel(self) -> None:
        """Teste sempre quebrado não é instável."""
        self.historico("ffffffffff")
        self.assertEqual(q.cmd_painel(self.raiz)["instaveis"], [])

    def test_falha_consertada_nao_e_instavel(self) -> None:
        """Falha consertada não é instável: falhou nas 3 mais antigas, passou depois, com um x no meio."""
        self.historico("fff")
        self.gravar(execucao("falhados", [("tests/a", "envia o e-mail", "passou")], "2026-01-04T00-00-00-000"))
        for i in range(5, 11):
            self.gravar(execucao("todos", [("tests/a", "envia o e-mail", "passou")], f"2026-01-{i:02d}T00-00-00-000"))
        self.assertEqual(q.cmd_painel(self.raiz)["instaveis"], [])

    def test_pulado_nao_conta_como_troca(self) -> None:
        self.historico("pspsp")
        self.assertEqual(q.cmd_painel(self.raiz)["instaveis"], [])

    def test_so_execucoes_completas_contam(self) -> None:
        self.historico("pfpfp", tipo="arquivo")
        self.assertEqual(q.cmd_painel(self.raiz)["instaveis"], [])


# ── Cenários do OpenSpec ─────────────────────────────────────────────────────


SPEC = """# github-issues Specification

## Requirements

### Requirement: Lote
O lote SHALL criar.

#### Scenario: Lote com filtro
- **WHEN** x
- **THEN** y

#### Scenario: Ação de Ênfase
- **WHEN** x
- **THEN** y
"""

DELTA = """## ADDED Requirements

### Requirement: Exportar
#### Scenario: Exporta CSV
#### Scenario: Exporta JSON
#### Scenario: Exporta vazio

## MODIFIED Requirements

### Requirement: Lista
#### Scenario: Lista ordenada
#### Scenario: Exporta CSV

## REMOVED Requirements

### Requirement: Velho
#### Scenario: Não conta

## ADDED Requirements

#### Scenario: Filtra datas
"""


class Specs(Raiz):
    def preparar(self, testes: list[str]) -> None:
        self.arquivo("openspec/specs/github-issues/spec.md", SPEC)
        self.arquivo("openspec/changes/add-export/specs/export/spec.md", DELTA)
        self.arquivo("openspec/changes/archive/2026-01-01-velha/specs/x/spec.md", DELTA)
        self.gravar(execucao("todos", [("t", nome, "passou") for nome in testes], "2026-01-01T00-00-00-000"))

    def test_cenario_pelo_nome_do_teste(self) -> None:
        """Cenário pelo nome do teste: começo do título, sem maiúsculas nem forma dos acentos."""
        decomposto = "ação de e\u0302nfase: ok"
        self.preparar(["lote com filtro: one issue per visible problem", decomposto])
        linha = next(l for l in q.cmd_painel(self.raiz)["specs"]["linhas"] if l["nome"] == "github-issues")
        self.assertEqual((linha["com_teste"], linha["total"], linha["sem_teste"]), (2, 2, []))
        self.assertEqual(linha["arquivo"], "openspec/specs/github-issues/spec.md")

    def test_change_com_cenarios_sem_teste(self) -> None:
        """Change com cenários sem teste: ADDED e MODIFIED sem repetir, REMOVED fora, archive fora."""
        self.preparar(["Exporta CSV: ok", "exporta json funciona", "lista ordenada"])
        linhas = q.cmd_painel(self.raiz)["specs"]["linhas"]
        self.assertEqual([l["nome"] for l in linhas if l["tipo"] == "change"], ["add-export"])
        change = next(l for l in linhas if l["nome"] == "add-export")
        self.assertEqual((change["com_teste"], change["total"]), (3, 5))
        self.assertEqual(change["sem_teste"], ["Exporta vazio", "Filtra datas"])

    def test_projeto_sem_openspec(self) -> None:
        """Projeto sem OpenSpec: a sub-aba diz isso."""
        self.assertEqual(q.cmd_painel(self.raiz)["specs"], {"existe": False, "completa": False, "linhas": []})

    def test_sem_execucao_completa_lista_sem_contagem(self) -> None:
        self.arquivo("openspec/specs/github-issues/spec.md", SPEC)
        self.gravar(execucao("arquivo", [("t", "lote com filtro", "passou")], "2026-01-01T00-00-00-000"))
        specs = q.cmd_painel(self.raiz)["specs"]
        self.assertFalse(specs["completa"])
        self.assertIsNone(specs["linhas"][0]["com_teste"])
        self.assertEqual(specs["linhas"][0]["sem_teste"], ["Lote com filtro", "Ação de Ênfase"])


# ── Ligação e testes novos (change create-tests-from-specs) ──────────────────


class Ligacao(Raiz):
    def spec(self, dominio: str, *cenarios: str) -> None:
        self.arquivo(f"openspec/specs/{dominio}/spec.md", "### Requirement: R\n" + "".join(f"#### Scenario: {c}\n" for c in cenarios))

    def delta(self, change: str, dominio: str, *cenarios: str) -> None:
        self.arquivo(
            f"openspec/changes/{change}/specs/{dominio}/spec.md",
            "## ADDED Requirements\n### Requirement: Novo\n" + "".join(f"#### Scenario: {c}\n" for c in cenarios),
        )

    def painel(self, runner: str, *testes: tuple[str, str] | dict) -> dict[str, dict]:
        """As linhas da sub-aba Specs com só esta execução no histórico."""
        shutil.rmtree(self.raiz / "qualidade" / "execucoes", ignore_errors=True)
        lista = [t if isinstance(t, dict) else {"arquivo": t[0], "nome": t[1], "id": t[1], "estado": "passou", "ms": 1.0, "mensagem": ""} for t in testes]
        self.gravar(execucao("todos", lista, "2026-01-01T00-00-00-000", runner=runner))
        return {l["nome"]: l for l in q.cmd_painel(self.raiz)["specs"]["linhas"]}

    def cobertos(self, runner: str, *testes: tuple[str, str] | dict) -> set[str]:
        linhas = self.painel(runner, *testes)
        return {nome for nome, l in linhas.items() if l["com_teste"] == l["total"]}

    # Títulos (D1)

    def test_nome_com_o_prefixo_ou_o_grupo_do_runner(self) -> None:
        """Nome com o prefixo ou o grupo do runner: a forma normal de cada um liga ao cenário."""
        self.spec("issues", "Lote com filtro")
        jest = {"arquivo": "a", "nome": "Issues lote com filtro", "titulo": "lote com filtro", "id": "x", "estado": "passou", "ms": 1.0, "mensagem": ""}
        for runner, teste in [
            ("pytest", ("t.py", "test_lote_com_filtro")),
            ("phpunit", ("T.php", "test_lote_com_filtro")),
            ("pest", ("T.php", "it lote com filtro")),
            ("pest", ("T.php", "`Issues` → it lote com filtro")),
            ("vitest", ("t.ts", "Issues > dentro > lote com filtro")),
            ("claude-plugin", ("t.ts", "Issues > lote com filtro: ok")),
            ("jest", jest),
            ("go", ("pkg", "TestIssues/Lote_com_filtro")),
            ("cargo", ("a.rs", "issues::tests::lote_com_filtro")),
            ("outro", ("a", "Lote com filtro")),
        ]:
            with self.subTest(runner=runner, teste=teste):
                self.assertEqual(self.cobertos(runner, teste), {"issues"})

    def test_o_nome_inteiro_continua_ligando(self) -> None:
        self.spec("a", "Grupo")
        for runner, nome in [("vitest", "Grupo > x"), ("pest", "Grupo → x"), ("go", "Grupo/x"), ("jest", "Grupo x"), ("pytest", "grupo x"), ("phpunit", "grupo x")]:
            with self.subTest(runner=runner):
                self.assertEqual(self.cobertos(runner, ("f", nome)), {"a"})

    def test_separador_e_prefixo_dentro_do_cenario(self) -> None:
        self.spec("a", "Menu > Sair")
        self.assertEqual(self.cobertos("vitest", ("f", "Grupo > Menu > Sair")), {"a"})
        self.spec("a", "Teste vazio", "Test vazio")
        self.assertEqual(self.cobertos("pytest", ("f", "test_teste_vazio"), ("f", "test_vazio")), {"a"})

    def test_prefixo_so_como_palavra_e_modulo_nao_cobre(self) -> None:
        self.spec("a", "inerario", "emunha")
        self.assertEqual(self.painel("pest", ("f", "itinerario"))["a"]["com_teste"], 0)
        self.assertEqual(self.painel("pytest", ("f", "testemunha"))["a"]["com_teste"], 0)
        self.spec("a", "Regras")
        self.assertEqual(self.painel("cargo", ("f", "regras::tests::outra"))["a"]["com_teste"], 0)
        self.spec("a", "???")
        self.assertEqual(self.painel("cargo", ("f", "a::b"))["a"]["com_teste"], 0)
        self.assertEqual(self.cobertos("vitest", ("f", "??? some")), {"a"})

    def test_jest_antigo_sem_titulo(self) -> None:
        self.spec("a", "Lote com filtro")
        self.assertEqual(self.painel("jest", ("f", "Issues lote com filtro"))["a"]["com_teste"], 0)
        self.assertEqual(self.cobertos("jest", ("f", "lote com filtro")), {"a"})

    def test_titulo_do_jest_chega_ao_historico(self) -> None:
        self.arquivo("falso.py", "import pathlib, shutil, sys\n"
                     f"alvo = pathlib.Path(sys.argv[1]); alvo.parent.mkdir(parents=True, exist_ok=True); shutil.copy({str(SAIDAS / 'jest.json')!r}, alvo)\n")
        self.config(**{**q.RUNNERS["jest"], "runner": "jest", "comando": [sys.executable, "falso.py"], "args_resultado": ["{res}"]})
        with mock.patch("sys.stdout"):
            q.main(["rodar", "--tipo", "todos", "--raiz", str(self.raiz)])
        gravado = json.loads(next((self.raiz / "qualidade/execucoes").glob("*.json")).read_text())
        teste = next(t for t in gravado["testes"] if t["nome"] == "grupo 1 caso 1")
        self.assertEqual(teste["titulo"], "caso 1")
        self.assertEqual(q.filtro_falhados("jest", [teste]), q.filtro_falhados("jest", [{k: v for k, v in teste.items() if k != "titulo"}]))

    # Domínio (D2)

    def test_cenario_repetido_com_o_dominio_no_arquivo(self) -> None:
        """Cenário repetido com o domínio no arquivo: conta só no domínio citado."""
        self.spec("regras", "Início")
        self.spec("proxy-http", "Início")
        linhas = self.painel("cargo", ("src/regras/testes.rs", "testes::inicio"))
        self.assertEqual((linhas["regras"]["com_teste"], linhas["proxy-http"]["com_teste"]), (1, 0))
        falta = linhas["proxy-http"]["faltam"][0]
        self.assertEqual((falta["repetido_em"], falta["sem_dominio"]), (["regras"], False))

    def test_cenario_repetido_sem_o_dominio(self) -> None:
        """Cenário repetido sem o domínio: não conta em nenhum, e diz por quê."""
        self.spec("regras", "Início")
        self.spec("proxy-http", "Início")
        for arquivo in ("tests/geral.rs", "/fora/regras/x.rs", ""):
            linhas = self.painel("cargo", (arquivo, "inicio"))
            self.assertEqual([(l["com_teste"], l["faltam"][0]["sem_dominio"]) for l in linhas.values()], [(0, True), (0, True)])

    def test_dominio_contido_em_outro(self) -> None:
        """Domínio contido em outro: o trecho mais longo vale, mesmo sem o cenário nele."""
        self.spec("proxy", "Início")
        self.spec("proxy-http", "Início")
        self.assertEqual(self.cobertos("cargo", ("tests/proxy_http.rs", "inicio")), {"proxy-http"})
        self.spec("proxy-http", "Outro")
        self.spec("regras", "Início")
        self.assertEqual(self.cobertos("cargo", ("tests/proxy_http.rs", "inicio")), set())

    def test_dominio_no_nome_e_outro_no_arquivo(self) -> None:
        """Domínio no nome e outro no arquivo: vale o do nome; dois no mesmo lugar contam nos dois."""
        self.spec("regras", "Banco lento")
        self.spec("eventos", "Banco lento")
        self.assertEqual(self.cobertos("cargo", ("tests/eventos.rs", "regras::banco_lento")), {"regras"})
        self.assertEqual(self.cobertos("cargo", ("tests/x.rs", "regras::eventos::banco_lento")), {"regras", "eventos"})
        self.assertEqual(self.cobertos("cargo", ("tests/x.rs", "banco_lento_em_eventos")), {"eventos"})

    def test_cenario_de_um_dominio_so(self) -> None:
        """Cenário de um domínio só: conta sem citar o domínio."""
        self.spec("regras", "Regra nova")
        self.assertEqual(self.cobertos("cargo", ("tests/geral.rs", "regra_nova")), {"regras"})

    def test_rascunho_de_change_com_o_mesmo_cenario(self) -> None:
        """Rascunho de change com o mesmo cenário: a spec principal não perde a contagem."""
        self.spec("regras", "Início")
        self.delta("nova", "painel", "Início")
        self.delta("outra", "regras", "Início")
        linhas = self.painel("cargo", ("tests/geral.rs", "inicio"))
        self.assertEqual({n: l["com_teste"] for n, l in linhas.items()}, {"regras": 1, "nova": 0, "outra": 1})
        self.assertEqual(linhas["nova"]["faltam"][0]["repetido_em"], ["regras"])

    def test_dominio_no_grupo_em_camelcase_e_aninhado(self) -> None:
        self.spec("proxy-http", "Início")
        self.spec("identity/user-auth", "Início")
        jest = {"arquivo": "a.ts", "nome": "proxy-http Início", "titulo": "Início", "id": "x", "estado": "passou", "ms": 1.0, "mensagem": ""}
        self.assertEqual(self.cobertos("jest", jest), {"proxy-http"})
        self.assertEqual(self.cobertos("vitest", ("a.ts", "proxy-http > Início")), {"proxy-http"})
        self.assertEqual(self.cobertos("phpunit", ("tests/ProxyHttpTest.php", "test_inicio")), {"proxy-http"})
        self.assertEqual(self.cobertos("go", ("pkg", "TestProxyHttp/Início")), {"proxy-http"})
        self.assertEqual(self.cobertos("pytest", ("tests/identity/test_user_auth.py", "test_inicio")), set())
        self.assertEqual(self.cobertos("pytest", ("tests/identity/user_auth.py", "test_inicio")), {"identity/user-auth"})

    def test_o_nome_do_cenario_nao_cita_o_dominio(self) -> None:
        self.spec("regras", "Regras vazias")
        self.spec("eventos", "Regras vazias")
        self.assertEqual(self.cobertos("cargo", ("tests/geral.rs", "regras_vazias")), set())
        self.assertEqual(self.cobertos("cargo", ("tests/geral.rs", "regras_vazias_regras")), {"regras"})

    # Nome pedido (D5)

    def test_nome_e_lugar_por_runner(self) -> None:
        """Nome no runner do projeto e Runner desconhecido."""
        esperado = {
            "cargo": ("função `lote_com_filtro`", "módulo `proxy_http`"),
            "pytest": ("função `test_lote_com_filtro`", "arquivo `test_proxy_http.py`"),
            "phpunit": ("método `test_lote_com_filtro`", "arquivo `ProxyHttpTest.php`"),
            "go": ('`t.Run("Lote com filtro", …)`', "função `TestProxyHttp`"),
            "outro": ('título "Lote com filtro"', "arquivo com `proxy-http` no nome"),
        }
        for runner in ("pest", "vitest", "jest", "claude-plugin"):
            esperado[runner] = ('título "Lote com filtro"', 'grupo `describe("proxy-http", …)`')
        for runner, par in esperado.items():
            with self.subTest(runner=runner):
                self.assertEqual(q._pedido("Lote com filtro", "proxy-http", runner), par)
        self.assertEqual(q.lugar_de_teste("identity/user-auth", "cargo"), "identity_user_auth")
        self.assertEqual(q.lugar_de_teste("identity/user-auth", "go"), "TestIdentityUserAuth")
        self.assertEqual(q.nome_de_teste("3 falhas", "cargo"), "test_3_falhas")
        self.assertEqual(q.nome_de_teste("Match", "cargo"), "test_match")
        for runner in ("cargo", "pytest", "phpunit"):
            self.assertEqual(q._pedido("???", "a", runner)[0], "")
        self.assertEqual(q._pedido('Diz "oi"\tcom @src/main.rs', "a", "vitest")[0], "título \"Diz 'oi' com src/main.rs\"")

    def test_nome_pedido_liga_ao_cenario(self) -> None:
        """Nome pedido liga ao cenário: em cada runner, no formato que ele grava, só no domínio pedido."""
        # O formato de cada runner sai das saídas reais de fixtures/saidas.
        def gravado(runner: str, nome: str, lugar: str) -> tuple[str, str] | dict:
            if runner == "cargo":
                return "src/lib.rs", f"{lugar}::{nome}"
            if runner in ("pytest", "phpunit"):
                return f"tests/{lugar}", nome
            if runner == "go":
                return "pkg", f"{lugar}/{nome.replace(' ', '_')}"
            if runner == "pest":
                return "tests/ATest.php", f"`{lugar}` → {nome}"
            if runner in ("vitest", "claude-plugin"):
                return "tests/a.test.ts", f"{lugar} > {nome}"
            if runner == "jest":
                return {"arquivo": "a.test.ts", "nome": f"{lugar} {nome}", "titulo": nome, "id": nome, "estado": "passou", "ms": 1.0, "mensagem": ""}
            return f"tests/{lugar}.x", nome

        for dominio, outro in [("proxy-http", "regras"), ("proxy", "proxy-http"), ("identity/user-auth", "user-auth")]:
            for cenario in ["Início", "3 falhas", "Match", "Teste a/b > c :: d", "Avisa user@host → fim", "`e` na lista, com \"aspas\""]:
                for pasta in (dominio, outro):
                    self.spec(pasta, cenario)
                for runner in [*q.RUNNERS, "outro"]:
                    with self.subTest(runner=runner, dominio=dominio, cenario=cenario):
                        teste = gravado(runner, q.nome_de_teste(cenario, runner), q.lugar_de_teste(dominio, runner))
                        self.assertEqual(self.cobertos(runner, teste), {dominio})
            shutil.rmtree(self.raiz / "openspec")

    def test_formato_real_dos_grupos(self) -> None:
        """Pest, PHPUnit e claude plugin test com grupo, capturados em 2026-12-23."""
        self.spec("proxy-http", "Lote com filtro")
        self.spec("regras", "Lote com filtro")
        pest = q.ler_junit(saida("pest-describe.xml"), RAIZ_FIXTURE, "pest")
        self.assertEqual([t["nome"] for t in pest], ["`proxy-http` → it lote com filtro", "`proxy-http` → Início @x", "`proxy-http` → `dentro` → mais fundo"])
        phpunit = q.ler_junit(saida("phpunit-junit.xml"), RAIZ_FIXTURE, "phpunit")
        self.assertEqual([(t["arquivo"], t["nome"]) for t in phpunit], [("tests/Unit/ProxyHttpTest.php", "test_lote_com_filtro")])
        plugin = q.ler_bun(saida("claude-plugin-describe.txt"))
        self.assertEqual([t["nome"] for t in plugin], ["proxy-http > Lote com filtro", "proxy-http > dentro > mais fundo"])
        for runner, testes in (("pest", pest), ("phpunit", phpunit), ("claude-plugin", plugin)):
            with self.subTest(runner=runner):
                self.assertEqual(self.cobertos(runner, *testes), {"proxy-http"})

    # Dados (D3)

    def test_faltam(self) -> None:
        self.config(runner="cargo")
        self.spec("export", "Velho")
        self.delta("add-export", "export", "Exporta vazio", "Filtra datas")
        self.delta("add-export", "lista", "Exporta vazio")
        linha = self.painel("cargo", ("a", "filtra_datas"))["add-export"]
        self.assertEqual((linha["total"], linha["com_teste"], linha["sem_teste"]), (3, 1, ["Exporta vazio", "Exporta vazio"]))
        self.assertEqual(
            linha["faltam"][0],
            {"cenario": "Exporta vazio", "dominio": "export", "requisito": "Novo", "arquivo": "openspec/changes/add-export/specs/export/spec.md",
             "repetido_em": ["lista"], "sem_dominio": False, "nome_pedido": "função `exporta_vazio`", "lugar": "módulo `export`"},
        )
        self.assertEqual(linha["faltam"][1]["arquivo"], "openspec/changes/add-export/specs/lista/spec.md")

    def test_faltam_sem_execucao_completa(self) -> None:
        self.spec("a", "Um", "Dois")
        linha = q.cmd_painel(self.raiz)["specs"]["linhas"][0]
        self.assertIsNone(linha["com_teste"])
        self.assertEqual([f["cenario"] for f in linha["faltam"]], ["Um", "Dois"])


# ── Cargo (change cargo-test-runner) ─────────────────────────────────────────

CARGO_T = ["cargo", "test", "--workspace", "--no-fail-fast"]
JSON_T = "--message-format=json-render-diagnostics"


def do_cargo(nome: str, arquivo: str = "core-lib/src/calc.rs", alvo: list[str] | None = None, modulo: str = "calc", pacote: str = "core-lib",
             estado: str = "falhou", id_: str | None = None) -> dict:
    return {"arquivo": arquivo, "nome": nome, "id": id_ or nome, "estado": estado, "ms": None, "mensagem": "",
            "cargo": {"pacote": pacote, "alvo": alvo or ["--lib"], "modulo": modulo}}


class Cargo(Raiz):
    def workspace(self, nome: str = "ws") -> None:
        """Copia os fontes de um dos workspaces das fixtures para a raiz."""
        shutil.copytree(AQUI / "fixtures" / "cargo" / nome, self.raiz, dirs_exist_ok=True)

    def texto(self, nome: str) -> str:
        """Uma saída real, com a raiz temporária no lugar de /projeto."""
        return saida(nome).replace("/projeto", str(self.raiz))

    def cargo(self, **campos) -> dict:
        self.config(**{"runner": "cargo", **q.RUNNERS["cargo"], **campos})
        return q.ler_config(self.raiz)[0]

    def falso(self, texto: str, codigo: int = 0, **campos) -> None:
        """Um cargo falso que imprime `texto` e sai com `codigo`."""
        self.arquivo("saida-falsa.txt", texto)
        self.arquivo("falso.py", f"import sys\nsys.stdout.write(open('saida-falsa.txt', encoding='utf-8').read())\nsys.exit({codigo})\n")
        self.cargo(**{"comando": [sys.executable, "falso.py"], "comando_cobertura": [sys.executable, "falso.py"], **campos})

    def ler(self, nome: str, codigo: int) -> dict[tuple[str, str], dict]:
        testes = q.ler_cargo(self.texto(nome), self.raiz, codigo)
        por_chave = {(t["arquivo"], t["nome"]): t for t in testes}
        self.assertEqual(len(por_chave), len(testes))
        return por_chave

    # Detecção e argv

    def test_projeto_rust(self) -> None:
        """Projeto Rust: grava o config do cargo."""
        self.workspace()
        self.assertEqual(q.cmd_detectar(self.raiz, gravar=True)["runner"], "cargo")
        config, _ = q.ler_config(self.raiz)
        self.assertEqual(q.montar_argv(config, "todos", None, []), [*CARGO_T, JSON_T])
        self.assertEqual(
            q.montar_argv(config, "cobertura", None, []),
            ["cargo", "llvm-cov", "test", "--workspace", "--ignore-run-fail", JSON_T, "--lcov", "--output-path=qualidade/tmp/cobertura.lcov"],
        )

    def test_cargo_junto_de_outro_runner(self) -> None:
        """Cargo junto de outro runner: com pytest.ini, o runner é o pytest."""
        self.arquivo("Cargo.toml")
        self.arquivo("pytest.ini")
        self.assertEqual(q.detectar_runner(self.raiz), "pytest")

    def test_comando_com_argumentos_do_binario(self) -> None:
        """Comando do cargo com argumentos do binário de teste: os do cargo entram antes do --."""
        config = self.cargo(comando=["cargo", "test", "--", "--test-threads=1"])
        self.assertEqual(q.montar_argv(config, "todos", None, []), ["cargo", "test", JSON_T, "--", "--test-threads=1"])
        self.assertEqual(
            q.montar_argv(config, "falhados", None, [do_cargo("calc::tests::a")]),
            ["cargo", "test", "-p", "core-lib", "--lib", JSON_T, "--", "--test-threads=1", "--exact", "calc::tests::a"],
        )

    # Leitura

    def test_workspace_com_arquivos_de_mesmo_nome(self) -> None:
        """Workspace com arquivos de mesmo nome: cada tests/integra.rs no seu pacote."""
        self.workspace()
        testes = self.ler("cargo-workspace.txt", 101)
        for pacote in ("app", "core-lib"):
            teste = testes[(f"{pacote}/tests/integra.rs", "integra_ok")]
            self.assertEqual(teste["cargo"], {"pacote": pacote, "alvo": ["--test", "integra"], "modulo": ""})
        self.assertEqual(testes[("app/src/main.rs", "tests::raiz")]["cargo"]["alvo"], ["--bin", "app"])
        self.assertEqual(len(testes), 13)
        self.assertTrue(all(t["ms"] is None for t in testes.values()))

    def test_falha_em_mais_de_um_alvo(self) -> None:
        """Falha em mais de um alvo: a unitária e o doctest, cada um com a sua mensagem."""
        self.workspace()
        falhas = {c: t["mensagem"] for c, t in self.ler("cargo-workspace.txt", 101).items() if t["estado"] == "falhou"}
        self.assertEqual(set(falhas), {("core-lib/src/calc.rs", "calc::tests::soma_errada"), ("core-lib/src/lib.rs", "triplo (line 11)")})
        self.assertIn("conta errada", falhas[("core-lib/src/calc.rs", "calc::tests::soma_errada")])
        self.assertIn("right: 5", falhas[("core-lib/src/lib.rs", "triplo (line 11)")])
        self.assertNotIn("failures:", "".join(falhas.values()))

    def test_teste_no_arquivo_do_modulo(self) -> None:
        """Teste no arquivo do módulo: calc em src/calc.rs, fila::item em src/fila/item.rs, o resto em lib.rs."""
        self.workspace()
        testes = self.ler("cargo-workspace.txt", 101)
        self.assertEqual(testes[("core-lib/src/calc.rs", "calc::tests::panico")]["estado"], "passou")
        self.assertEqual(testes[("core-lib/src/calc.rs", "calc::tests::pulado")]["estado"], "pulado")
        self.assertEqual(testes[("core-lib/src/fila/item.rs", "fila::item::tests::lote_com_filtro")]["cargo"]["modulo"], "fila::item")
        self.assertEqual(testes[("core-lib/src/lib.rs", "tests::raiz")]["cargo"]["modulo"], "")
        self.assertEqual(testes[("core-lib/src/calc.rs", "calc::soma (line 1)")]["cargo"], {"pacote": "core-lib", "alvo": ["--doc"], "modulo": "calc"})

    def test_saida_que_imita_um_resultado(self) -> None:
        """Saída de um teste que imita um resultado: a linha fica na mensagem, e não vira teste."""
        self.workspace()
        testes = self.ler("cargo-workspace.txt", 101)
        self.assertFalse([n for _, n in testes if n == "outro"])
        self.assertTrue(testes[("core-lib/src/calc.rs", "calc::tests::soma_errada")]["mensagem"].startswith("test outro ... ok"))

    def test_processo_de_teste_abortado(self) -> None:
        """Processo de teste abortado: a falha do alvo, com a saída dele, e os outros alvos."""
        self.workspace("aborta")
        testes = self.ler("cargo-abort.txt", 101)
        abortou = testes[("src/lib.rs", q.ALVO_SEM_RESULTADO)]
        self.assertEqual(abortou["estado"], "falhou")
        self.assertIn("SIGABRT", abortou["mensagem"])
        self.assertEqual(testes[("src/lib.rs", "passa_antes")]["estado"], "passou")
        self.assertIn("meu harness", testes[("tests/proprio.rs", q.ALVO_SEM_RESULTADO)]["mensagem"])
        self.assertFalse([a for a, _ in testes if a == "tests/proprio_ok.rs"])
        doctests = {n: t["estado"] for (_, n), t in testes.items() if t["cargo"]["alvo"] == ["--doc"]}
        self.assertEqual(doctests, {"a (line 1)": "passou", "a (line 4)": "passou", "a (line 7)": "passou", "a (line 10)": "passou", "a (line 13)": "pulado"})

    def test_aborto_depois_de_uma_falha(self) -> None:
        """Aborto depois de uma falha: aparecem o teste que falhou e a falha do alvo, também com cobertura."""
        self.workspace("aborta")
        for nome, codigo in (("cargo-abort.txt", 101), ("cargo-cobertura.txt", 0)):
            with self.subTest(nome=nome):
                falhas = {c for c, t in self.ler(nome, codigo).items() if t["estado"] == "falhou"}
                self.assertEqual(falhas, {
                    ("src/lib.rs", q.ALVO_SEM_RESULTADO),
                    ("tests/falha_e_aborta.rs", "a_falha"),
                    ("tests/falha_e_aborta.rs", q.ALVO_SEM_RESULTADO),
                    ("tests/proprio.rs", q.ALVO_SEM_RESULTADO),
                })

    def test_erro_do_cargo_nao_reconhecido(self) -> None:
        """Erro do cargo não reconhecido: um código de erro sem falha lida vira uma falha geral."""
        self.assertEqual([(t["arquivo"], t["nome"]) for t in q.ler_cargo(self.texto("cargo-sem-testes.txt") + "algo quebrou\n", self.raiz, 101)],
                         [("Cargo.toml", q.CARGO_COM_ERRO)])
        fim = q.ler_cargo(self.texto("cargo-sem-testes.txt") + "error: 1 target failed:\n    `--lib`\n", self.raiz, 0)
        self.assertEqual(fim[0]["estado"], "falhou")
        self.assertIn("1 target failed", fim[0]["mensagem"])

    def test_projeto_rust_sem_testes(self) -> None:
        """Projeto Rust sem testes: um resultado vazio, e não uma execução sem resultado."""
        self.falso(self.texto("cargo-sem-testes.txt"))
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertEqual((feito["testes"], feito["sem_resultado"]), ([], False))
        self.assertFalse(q.cmd_painel(self.raiz)["lentos_sem_tempo"])

    def test_erro_de_compilacao(self) -> None:
        """Erro de compilação: sem resultado, e o erro aparece mesmo depois de 60 linhas Compiling."""
        progresso = "".join(f"   Compiling dep{i} v1.0.0\n" for i in range(60))
        self.falso(progresso + self.texto("cargo-nao-compila.txt"), 101)
        feito = q.cmd_rodar(self.raiz, "todos", None, None)
        self.assertEqual((feito["saida"], feito["sem_resultado"]), (101, True))
        self.assertTrue(feito["saida_inicio"].startswith("error[E0308]: mismatched types"))
        self.assertNotIn("Compiling", feito["saida_inicio"])
        self.assertNotIn('"reason"', feito["saida_inicio"])

    def test_cores_nao_atrapalham(self) -> None:
        self.workspace()
        link = "\x1b]8;;https://doc.rust-lang.org\x1b\\"
        colorido = self.texto("cargo-workspace.txt").replace("     Running", f"\x1b[1m\x1b[92m     Running\x1b[0m{link}").replace("error:", "\x1b[91merror\x1b[0m:")
        self.assertEqual(q.ler_cargo(colorido, self.raiz, 101), q.ler_cargo(self.texto("cargo-workspace.txt"), self.raiz, 101))

    def test_sem_as_linhas_json(self) -> None:
        self.workspace()
        texto = "\n".join(l for l in self.texto("cargo-workspace.txt").splitlines() if not l.startswith("{"))
        testes = q.ler_cargo(texto, self.raiz, 101)
        self.assertEqual(len(testes), 13)
        self.assertEqual({t["cargo"]["pacote"] for t in testes}, {""})
        self.assertEqual([t["nome"] for t in testes if t["arquivo"] == "tests/integra.rs"], ["integra_ok", "integra_ok (outro alvo)"])

    def test_raiz_relativa_ou_por_link(self) -> None:
        self.workspace()
        esperado = q.ler_cargo(self.texto("cargo-workspace.txt"), self.raiz.resolve(), 101)
        with tempfile.TemporaryDirectory() as outra:
            link = Path(outra) / "link"
            link.symlink_to(self.raiz)
            self.assertEqual(q.ler_cargo(self.texto("cargo-workspace.txt"), link, 101), esperado)
        antes = os.getcwd()
        os.chdir(self.raiz)
        try:
            self.assertEqual(q.ler_cargo(self.texto("cargo-workspace.txt"), Path("."), 101), esperado)
        finally:
            os.chdir(antes)
        self.assertEqual(len(esperado), 13)

    def test_alvo_fora_das_linhas_json_nao_some(self) -> None:
        self.workspace()
        texto = self.texto("cargo-workspace.txt").replace('"executable":"', '"executable":"/outro')
        self.assertEqual(len(q.ler_cargo(texto, self.raiz, 101)), 13)

    def test_tempo_esgotado_no_meio_de_um_alvo(self) -> None:
        self.workspace()
        texto = self.texto("cargo-workspace.txt").split("test calc::tests::soma_certa")[0]
        testes = q.ler_cargo(texto, self.raiz, -15, esgotado=True)
        self.assertEqual([t["nome"] for t in testes], ["tests::raiz", "integra_ok", "calc::tests::pulado"])

    def test_outros_alvos_e_modulo_repetido(self) -> None:
        self.arquivo("Cargo.toml", '[workspace.package]\nname = "errado"\n[package]\nauthors = ["x"]\nname = "uno"\n')
        self.arquivo("tests/common/mod.rs")
        texto = ""
        for tipo, nome, src in (("bin", "b", "src/bin/b.rs"), ("example", "e", "examples/e.rs"), ("bench", "m", "benches/m.rs"), ("test", "x", "tests/x.rs"), ("test", "y", "tests/y.rs")):
            alvo = {"kind": [tipo], "name": nome, "src_path": str(self.raiz / src)}
            linha = {"reason": "compiler-artifact", "manifest_path": str(self.raiz / "Cargo.toml"), "target": alvo, "executable": str(self.raiz / "target" / nome)}
            texto += json.dumps(linha, separators=(",", ":")) + "\n"
        for nome in "bemxy":
            texto += f"     Running unittests z (target/{nome})\n\nrunning 1 test\ntest common::t ... ok\n\ntest result: ok.\n\n"
        testes = q.ler_cargo(texto, self.raiz)
        self.assertEqual([t["cargo"]["alvo"] for t in testes], [["--bin", "b"], ["--example", "e"], ["--bench", "m"], ["--test", "x"], ["--test", "y"]])
        self.assertEqual({t["cargo"]["pacote"] for t in testes}, {"uno"})
        self.assertEqual([(t["arquivo"], t["nome"], t["id"]) for t in testes[3:]],
                         [("tests/common/mod.rs", "common::t", "common::t"), ("tests/common/mod.rs", "common::t (y)", "common::t")])

    # a e x

    def argv(self, tipo: str, alvo: str | None, testes: list[dict], **campos) -> tuple[list[str], bool]:
        """O que vem depois de `cargo test --no-fail-fast`, sem o --message-format, e se há aviso."""
        config = self.cargo(**campos)
        filtro = q.filtro_cargo(tipo, alvo, testes)
        argv = q.montar_argv(config, tipo, alvo, testes)
        return [a for a in argv[2:] if a not in (JSON_T, "--no-fail-fast")], filtro is None or filtro[2]

    def test_arquivo_de_um_modulo_rust(self) -> None:
        """Arquivo de um módulo Rust: o módulo, no pacote dele, com os doctests do arquivo."""
        calc = "core-lib/src/calc.rs"
        self.assertEqual(self.argv("arquivo", calc, [do_cargo("calc::tests::a")]), (["-p", "core-lib", "--", "calc::", calc], False))
        raiz = do_cargo("tests::raiz", "core-lib/src/lib.rs", modulo="")
        self.assertEqual(self.argv("arquivo", "core-lib/src/lib.rs", [raiz]), (["-p", "core-lib"], True))
        comum = "app/tests/common/mod.rs"
        testes = [do_cargo("common::t", comum, ["--test", n], "common", "app") for n in ("x", "y")]
        self.assertEqual(self.argv("arquivo", comum, testes), (["-p", "app", "--test", "x", "--test", "y", "--", "common::"], False))
        integra = do_cargo("integra_ok", "app/tests/integra.rs", ["--test", "integra"], "", "app")
        self.assertEqual(self.argv("arquivo", "app/tests/integra.rs", [integra]), (["-p", "app", "--test", "integra"], False))
        self.assertEqual(self.argv("arquivo", "a b/src/calc.rs", [do_cargo("calc::t", "a b/src/calc.rs")]), (["-p", "core-lib"], True))

    def test_a_depois_de_uma_execucao_com_cobertura(self) -> None:
        """a depois de uma execução com cobertura: os doctests entram, mesmo fora da última execução."""
        self.cargo()
        calc = "core-lib/src/calc.rs"
        self.gravar(execucao("cobertura", [do_cargo("calc::tests::a", estado="passou")], "2026-01-01T00-00-00-000", runner="cargo"))
        feito = q.cmd_rodar(self.raiz, "arquivo", calc, None, so_argv=True)
        self.assertEqual(feito["argv"], ["cargo", "test", "--no-fail-fast", "-p", "core-lib", JSON_T, "--", "calc::", calc])
        self.assertIsNone(feito["aviso"])

    def test_so_os_que_falharam_no_cargo(self) -> None:
        """Só os que falharam no cargo: --exact com cada nome, nos alvos e pacotes deles."""
        falhas = [do_cargo("calc::tests::soma"), do_cargo("calc::tests::divide")]
        self.assertEqual(self.argv("falhados", None, falhas), (["-p", "core-lib", "--lib", "--", "--exact", "calc::tests::soma", "calc::tests::divide"], False))

    def test_doctest_que_falhou(self) -> None:
        """Doctest que falhou: roda pelo arquivo, sem --exact, com o aviso."""
        lib = "core-lib/src/lib.rs"
        doc = do_cargo("triplo (line 11)", lib, ["--doc"], "", id_=f"{lib} - triplo (line 11)")
        self.assertEqual(self.argv("falhados", None, [doc]), (["-p", "core-lib", "--doc", "--", lib], True))
        self.assertEqual(self.argv("falhados", None, [do_cargo("tests::raiz", lib, modulo=""), doc]), (["-p", "core-lib", "--", "tests::raiz", lib], True))
        abortou = do_cargo(q.ALVO_SEM_RESULTADO, lib, modulo="")
        self.assertEqual(self.argv("falhados", None, [do_cargo("calc::a"), abortou]), (["-p", "core-lib"], True))

    def test_a_e_x_sem_pacote_conhecido(self) -> None:
        geral = {"arquivo": "Cargo.toml", "nome": q.CARGO_COM_ERRO, "id": q.CARGO_COM_ERRO, "cargo": {"pacote": "", "alvo": [], "modulo": ""}}
        self.assertEqual(self.argv("falhados", None, [do_cargo("calc::a"), geral]), (["--workspace"], True))
        self.assertEqual(self.argv("arquivo", "src/novo.rs", []), (["--workspace"], True))
        self.assertEqual(q.cmd_rodar(self.raiz, "arquivo", "src/novo.rs", None, so_argv=True)["aviso"], q.CARGO_JUNTO)

    def test_selecao_do_comando_sai_em_a_e_x(self) -> None:
        comando = ["cargo", "test", "--workspace", "--exclude", "x", "--package=y", "-pw", "-p", "k", "--lib", "--test=t", "--features", "z", "--no-fail-fast"]
        self.assertEqual(self.argv("falhados", None, [do_cargo("calc::a")], comando=comando)[0], ["--features", "z", "-p", "core-lib", "--lib", "--", "--exact", "calc::a"])

    def test_teste_pedido_que_nao_existe_mais(self) -> None:
        """Teste pedido que não existe mais: o aviso diz quantos não foram encontrados."""
        self.workspace()
        self.falso(self.texto("cargo-workspace.txt"), 101)
        lib = "core-lib/src/lib.rs"
        self.gravar(execucao("todos", [
            do_cargo("calc::tests::nome_velho"),
            do_cargo("calc::tests::soma_errada"),
            do_cargo("triplo (line 99)", lib, ["--doc"], "", id_=f"{lib} - triplo (line 99)"),
        ], "2026-01-01T00-00-00-000", runner="cargo"))
        self.assertEqual(q.cmd_rodar(self.raiz, "falhados", None, None)["aviso"], "1 dos testes pedidos não foram encontrados: t roda todos")

    def test_arquivo_sem_testes(self) -> None:
        """Arquivo sem testes: o aviso diz o arquivo."""
        self.falso(self.texto("cargo-sem-testes.txt"))
        self.gravar(execucao("todos", [do_cargo("calc::a", "src/calc.rs")], "2026-01-01T00-00-00-000", runner="cargo"))
        self.assertEqual(q.cmd_rodar(self.raiz, "arquivo", "src/calc.rs", None)["aviso"], "nenhum teste encontrado em src/calc.rs: t roda todos")

    # Cobertura

    def test_cobertura_de_um_projeto_rust(self) -> None:
        """Cobertura de um projeto Rust: as porcentagens, as faixas e a falha, com o código 0."""
        self.workspace()
        self.arquivo("fonte.lcov", self.texto("cargo.lcov"))
        self.falso(self.texto("cargo-workspace.txt"))
        falso = (self.raiz / "falso.py").read_text().replace("import sys\n", "import shutil, sys\nshutil.copy('fonte.lcov', 'qualidade/tmp/cobertura.lcov')\n")
        self.arquivo("falso.py", falso)
        feito = q.cmd_rodar(self.raiz, "cobertura", None, None)
        self.assertEqual(sum(1 for t in feito["testes"] if t["estado"] == "falhou"), 2)
        calc = next(a for a in feito["cobertura"]["arquivos"] if a["arquivo"] == "core-lib/src/calc.rs")
        linhas = [l for l in saida("cargo.lcov").split("SF:/projeto/core-lib/src/calc.rs")[1].split("end_of_record")[0].splitlines() if l.startswith(("LF", "LH"))]
        total, cobertas = (int(next(l for l in linhas if l.startswith(c))[3:]) for c in ("LF:", "LH:"))
        self.assertEqual(calc["pct"], q.arredondar(cobertas * 100 / total))
        self.assertIn([8, 10], calc["sem_cobertura"])
        self.assertIsNone(feito["cobertura"]["dica"])

    def test_lcov_com_linha_repetida(self) -> None:
        lida = q.ler_lcov("SF:/p/a.rs\nDA:1,0\nDA:1,3\nDA:2,0\nend_of_record\nSF:/p/b.rs\nDA:1,1\nDA:2,1\nend_of_record\n", Path("/p"))
        self.assertEqual(lida, {"total": 75.0, "arquivos": [{"arquivo": "a.rs", "pct": 50.0, "sem_cobertura": [[2, 2]]}, {"arquivo": "b.rs", "pct": 100.0, "sem_cobertura": []}]})

    def test_sem_cargo_llvm_cov(self) -> None:
        """Sem cargo-llvm-cov: a dica diz o que instalar."""
        self.falso(self.texto("cargo-sem-llvm-cov.txt"), 101)
        self.assertEqual(q.cmd_rodar(self.raiz, "cobertura", None, None)["cobertura"]["dica"], "cobertura indisponível: instale cargo-llvm-cov")

    def test_sem_llvm_tools(self) -> None:
        """Sem llvm-tools: a dica diz o comando do rustup, e a instalação automática fica desligada."""
        self.falso(self.texto("cargo-sem-llvm-tools.txt"), 1)
        self.assertEqual(q.cmd_rodar(self.raiz, "cobertura", None, None)["cobertura"]["dica"], "cobertura indisponível: rode rustup component add llvm-tools")
        self.arquivo("falso.py", "import os\nprint('setup:', os.environ.get('CARGO_LLVM_COV_SETUP'))\n")
        for valor in (None, "yes"):
            with self.subTest(valor=valor), mock.patch.dict(os.environ):
                os.environ.pop("CARGO_LLVM_COV_SETUP", None)
                if valor:
                    os.environ["CARGO_LLVM_COV_SETUP"] = valor
                self.assertEqual(q.cmd_rodar(self.raiz, "cobertura", None, None)["saida_inicio"], "setup: no")
        self.config(comando=[sys.executable, "falso.py"])
        with mock.patch.dict(os.environ, {"CARGO_LLVM_COV_SETUP": "yes"}):
            self.assertEqual(q.cmd_rodar(self.raiz, "todos", None, None)["saida_inicio"], "setup: yes")

    # Painel

    def test_runner_sem_tempo_por_teste(self) -> None:
        """Runner sem tempo por teste: o painel diz que faltam os tempos."""
        self.gravar(execucao("todos", [do_cargo("a", estado="passou")], "2026-01-01T00-00-00-000", runner="cargo"))
        painel = q.cmd_painel(self.raiz)
        self.assertEqual((painel["lentos"], painel["lentos_sem_tempo"]), ([], True))
        self.gravar(execucao("todos", [("a", "t", "passou")], "2026-01-02T00-00-00-000"))
        self.assertFalse(q.cmd_painel(self.raiz)["lentos_sem_tempo"])

    def test_cenario_pelo_nome_da_funcao_rust(self) -> None:
        """Cenário pelo nome da função Rust: sem acentos nem pontuação, em qualquer runner."""
        self.arquivo("openspec/specs/aba/spec.md", "#### Scenario: Execução: só o que falhou\n#### Scenario: ???\n")
        nome = "aba::tests::execucao_so_o_que_falhou"
        self.gravar(execucao("todos", [do_cargo(nome, estado="passou")], "2026-01-01T00-00-00-000", runner="cargo"))
        self.assertEqual(q.cmd_painel(self.raiz)["specs"]["linhas"][0]["sem_teste"], ["???"])
        self.gravar(execucao("todos", [("a", "execucao_so_o_que_falhou", "passou")], "2026-01-02T00-00-00-000"))
        self.assertEqual(q.cmd_painel(self.raiz)["specs"]["linhas"][0]["com_teste"], 1)

    def test_execucao_sem_resultado_nao_apaga_a_contagem(self) -> None:
        """Execução sem resultado não apaga a contagem: vale a última completa com resultado."""
        self.arquivo("openspec/specs/github-issues/spec.md", SPEC)
        self.gravar(
            execucao("todos", [("t", "lote com filtro", "passou")], "2026-01-01T00-00-00-000"),
            execucao("cobertura", [], "2026-01-02T00-00-00-000", sem_resultado=True),
        )
        self.assertEqual(q.cmd_painel(self.raiz)["specs"]["linhas"][0]["com_teste"], 1)


# ── Histórico ────────────────────────────────────────────────────────────────


class Historico(Raiz):
    def carimbos(self) -> list[str]:
        return sorted(p.stem for p in (self.raiz / "qualidade/execucoes").glob("*.json"))

    def test_aba_aberta_depois_de_reiniciar(self) -> None:
        """Aba aberta depois de reiniciar: o painel lê a execução mais recente, sem rodar nada."""
        self.gravar(execucao("todos", [("a", "velha", "passou")], "2026-01-01T00-00-00-000"), execucao("arquivo", [("a", "nova", "falhou")], "2026-01-02T00-00-00-000"))
        self.assertEqual(q.cmd_painel(self.raiz)["ultima"]["testes"][0]["nome"], "nova")

    def test_mais_de_30_execucoes(self) -> None:
        """Mais de 30 execuções: a mais antiga sai, e ficam 30."""
        for i in range(31):
            q.gravar_execucao(self.raiz, execucao("todos", [], f"2026-01-01T00-00-{i:02d}-000"))
        q.podar(self.raiz)
        carimbos = self.carimbos()
        self.assertEqual(len(carimbos), 30)
        self.assertNotIn("2026-01-01T00-00-00-000", carimbos)

    def test_ultima_completa_preservada(self) -> None:
        """Última completa preservada: 30 execuções de a e x não apagam a última todos nem a última cobertura."""
        q.gravar_execucao(self.raiz, execucao("todos", [], "2026-01-01T00-00-00-000"))
        q.gravar_execucao(self.raiz, execucao("cobertura", [], "2026-01-01T00-00-01-000"))
        for i in range(30):
            q.gravar_execucao(self.raiz, execucao("arquivo" if i % 2 else "falhados", [], f"2026-01-02T00-00-{i:02d}-000"))
        q.podar(self.raiz)
        carimbos = self.carimbos()
        self.assertEqual(len(carimbos), 32)
        self.assertIn("2026-01-01T00-00-00-000", carimbos)
        self.assertIn("2026-01-01T00-00-01-000", carimbos)

    def test_carimbo_repetido_ganha_sufixo(self) -> None:
        q.gravar_execucao(self.raiz, execucao("todos", [], "2026-01-01T00-00-00-000"))
        q.gravar_execucao(self.raiz, execucao("todos", [], "2026-01-01T00-00-00-000"))
        self.assertEqual(self.carimbos(), ["2026-01-01T00-00-00-000", "2026-01-01T00-00-00-000-2"])
        self.assertEqual(list((self.raiz / "qualidade/tmp").glob("*.part")), [])

    def test_carimbo_com_milissegundos(self) -> None:
        self.assertRegex(q.carimbo_agora(), r"^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}$")


class Linha(Raiz):
    def test_main_imprime_json(self) -> None:
        self.arquivo("go.mod", "module x\n")
        import contextlib
        import io

        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            self.assertEqual(q.main(["detectar", "--raiz", str(self.raiz)]), 0)
        self.assertEqual(json.loads(buffer.getvalue())["runner"], "go")


if __name__ == "__main__":
    unittest.main()
