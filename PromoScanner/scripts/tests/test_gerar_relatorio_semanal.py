"""Testes unitários das regras do gerador (sem ficheiros Excel)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import gerar_relatorio_semanal as g  # noqa: E402


def linha(artigo, umv, marca, ins, p, v, obs=None, pd_promo=1.0, pd_prat=1.0, desc=None, conv="N", diretor="D"):
    r = [None] * 60
    r[g.L_E], r[g.L_G], r[g.L_H], r[g.L_I] = artigo, umv, marca, ins
    r[g.L_P], r[g.L_V], r[g.L_AA] = p, v, obs
    r[g.L_Y], r[g.L_Z], r[g.L_AB] = desc, conv, diretor
    r[g.L_AZ], r[g.L_BA] = pd_promo, pd_prat
    return r


ART = [{"diretor": "D", "gestor": "G", "cod_area": 1, "desc_area": "A", "cod_div": 2, "div": "V", "cat": "C",
        "subcat": "S", "tipo": "PROPRIA", "artigo": 100, "desc": "X", "umv": "UN", "peso": 10.0,
        "pd_promo": 1.0, "pd_prat": 1.0}]


def test_xround_meio_para_cima():
    assert g.xround(2.345, 2) == 2.35
    assert g.xround(-2.345, 2) == -2.35


def test_pd_promo_tem_espaco():
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 1.5, 1.5, pd_promo=0.89, pd_prat=0.99)]
    R = g.gerar(rows, ART, [{}] * 7, 202648)[0]
    assert R["U"] == " 0.89"


def test_concorrente_minimo_e_grupo_continente():
    rows = [linha(100, "UN", "PROPRIA", "Continente", 1.2, 1.2),
            linha(100, "UN", "PROPRIA", "CNT BOM DIA", 1.1, 1.1)]
    R = g.gerar(rows, ART, [{}] * 7, 202648)[0]
    assert R["AF"] == 1.1
    assert R["AI"] == g.xround(1.0, 2) - 1.1


def test_concorrente_em_promocao():
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 0.8, 0.8, obs="Promoção")]
    R = g.gerar(rows, ART, [{}] * 7, 202648)[0]
    assert R["BH"] == " 0.8"


def test_artigo_sem_recolhas_fica_fora():
    rows = [linha(999, "UN", "PROPRIA", "Lidl", 1, 1)]
    assert g.gerar(rows, ART, [{}] * 7, 202648) == []


def test_nunca_escreve_erros_excel():
    assert g.limpar("#VALUE!") is None
    assert g.limpar("#DIV/0!") is None
    assert g.limpar(" 1.5") == " 1.5"


def test_convertido_vem_da_linha_do_preco_minimo():
    # Caso 893466 W50: Lidl Alverca convertido (1,91) aparece primeiro; LIDL Rio de Mouro
    # não convertido em promoção (1,51) é o mínimo -> não pode surgir como convertido.
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 1.91, 1.91, desc="ALHO 500G", conv=1),
            linha(100, "UN", "PROPRIA", "LIDL", 1.51, 1.91, obs="Promoção", desc="ALHO UN", conv=0)]
    R = g.gerar(rows, ART, [{}] * 7, 202650)[0]
    assert R["BH"] == " 1.51"  # promoção vem da recolha mais barata
    assert R["BJ"] == 0
    assert R["BK"] == "ALHO UN"


def test_convertido_mantem_se_quando_minimo_e_convertido():
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 2.39, 2.39, conv=0),
            linha(100, "UN", "PROPRIA", "Lidl", 1.91, 1.91, conv=1)]
    R = g.gerar(rows, ART, [{}] * 7, 202650)[0]
    assert R["BH"] == 1.91
    assert R["BJ"] == 1


def test_convertido_empate_informacao_complementar():
    rows = [linha(100, "UN", "PROPRIA", "Mercadona", 1.92, 1.92, conv=0),
            linha(100, "UN", "PROPRIA", "Mercadona", 1.92, 1.92, conv=1, desc="ALHO KG")]
    R = g.gerar(rows, ART, [{}] * 7, 202650)[0]
    assert R["CM"] == 1
    assert R["CN"] == "ALHO KG"


def test_promocao_vem_do_preco_minimo():
    # recolha mais barata em promoção, outra mais cara sem promoção -> promoção
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 1.91, 1.91),
            linha(100, "UN", "PROPRIA", "Lidl", 1.51, 1.91, obs="Promoção")]
    assert g.gerar(rows, ART, [{}] * 7, 202650)[0]["BH"] == " 1.51"
    # mínimo sem promoção, mais cara em promoção -> sem promoção
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 1.40, 1.40),
            linha(100, "UN", "PROPRIA", "Lidl", 1.51, 1.91, obs="Promoção")]
    assert g.gerar(rows, ART, [{}] * 7, 202650)[0]["BH"] == 1.4


def test_promocao_empate_informacao_complementar():
    rows = [linha(100, "UN", "PROPRIA", "Lidl", 1.51, 1.51),
            linha(100, "UN", "PROPRIA", "Lidl", 1.51, 1.91, obs="Promoção")]
    assert g.gerar(rows, ART, [{}] * 7, 202650)[0]["BH"] == " 1.51"


def test_convertido_calculado_pelos_precos_da_lista():
    # Lidl Alverca: 2,39 -> 1,91 (convertido); LIDL Rio de Mouro: 1,51 = 1,51 (não convertido)
    a = linha(100, "UN", "PROPRIA", "Lidl", 1.91, 1.91, conv="N")
    a[g.L_P - 1], a[g.L_V - 1] = 2.39, 2.39
    b = linha(100, "UN", "PROPRIA", "LIDL", 1.51, 1.91, obs="Promoção", conv="S")
    b[g.L_P - 1], b[g.L_V - 1] = 1.51, 1.91
    assert g.convertido_lista(a) == 1
    assert g.convertido_lista(b) == 0
    R = g.gerar([a, b], ART, [{}] * 7, 202650)[0]
    assert R["BH"] == " 1.51" and R["BJ"] == 0
    # se o mínimo for o convertido, sinaliza
    a2 = list(a); a2[g.L_P], a2[g.L_V] = 1.40, 1.40
    assert g.gerar([a2, b], ART, [{}] * 7, 202650)[0]["BJ"] == 1


def test_hel_conta_semanas_high():
    hist = [{"PROPRIA100UN": {"PD": 2.0, "CNT": 1.0, "LIDL": None, "MCD": None, "AUCHAN": None, "ITM": None, "ALDI": None}}] * 7
    rows = [linha(100, "UN", "PROPRIA", "Continente", 0.5, 0.5, pd_promo=1.0, pd_prat=1.0)]
    R = g.gerar(rows, ART, hist, 202648)[0]
    assert R["AX"] == 8
    assert R["AZ"] == ""  # histórico vazio -> ""
