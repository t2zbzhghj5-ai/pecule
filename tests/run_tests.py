"""Batterie de tests de Pécule (navigateur automatisé).

  python3 tests/run_tests.py                      # avec le fichier iCompta fictif
  python3 tests/run_tests.py --icompta mon.cdb    # en plus : comparaison avec un vrai fichier iCompta
  python3 tests/run_tests.py -k cartes            # seulement les tests dont le nom contient « cartes »

Prérequis : pip install playwright && playwright install chromium
Aucune donnée personnelle dans ce dossier : le fichier iCompta de test est inventé (fixture_icompta.py).
"""
import argparse
import datetime as dt
import http.server
import json
import os
import re
import sqlite3
import sys
import threading
import traceback

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(HERE, "out")
NOW = dt.datetime(2026, 11, 11, 10, 0)
DATES = ["2026-11-11", "2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28"]
MOBILE, DESKTOP = {"width": 390, "height": 844}, {"width": 1440, "height": 900}
BAD_TEXT = re.compile(r"\bNaN\b|undefined|Invalid Date|\[object|\bnull\s?€|Infinity")
# version installée (données sur l'appareil) : rien ne doit parler de Claude ni d'une synchronisation entre appareils
STANDALONE_TEXT = re.compile(r"Claude|tous tes appareils|espace personnel|🏷")

sys.path.insert(0, HERE)
import fixture_icompta  # noqa: E402

# ---------------------------------------------------------------- serveur (avec accès de test aux calculs)
HOOK = ('window.__dbg = {A, aheadSer, aheadNeg, aheadTxt, accEnd, S, Store, Hist, NAV, SHEET, occurrences, quickParse, balance, amtFor, accList, today, budgets, lineAt, cardNext, cardPending, '
        'halfWanted, halfPartsOf, halfParts, halfName, halfFrom, halfJoint, halfNeedsOk, halfDate, healthChecksAll, dataChecks, lineBudget, lineActual, prOn, prMonth, glanceState, shownBal, cats, catIc, guessIc, baseAmt, envAt, lineAt, lineById, linesOf, setLineAmount, restEndOf, parseBankText, half50, half50Due, half50Msg, healthChecks, hKey, kidsOf, cardNext, runBal, addDays, updCheck, UPD, APP_VERSION, prItems, nextPending, fitViewport, bdgGroups, dueAsks, dueStart, dailySeries, lineMoved, lineMoves, flows, monthBilan, repMonth, repPlanned, immOps, cardSpent30, qkSuggest, SIM, sims, simStale, simResult, simView, withView, simHyps, SIMPG, mainAcc, loanMonthly, prRatio, simSeries, fmt0, addMonths, simPoints, simStopDay, dayShort, dayShort1, fmt, SIMED, ETSI, etsiSet, etsiRow, simKey, prevPoints, lineName, normLine, periodsOf, dueDay, vacSeq, vacNext, datedLine, prMonth, supAt, PR_IDS, ymAdd, lineBudget, accBuckets, halfPlan, prTxMonth};\n')


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def do_GET(self):
        # l'app est découpée en plusieurs fichiers (js/) : le point d'accroche est dans js/app.js
        path = self.path.split("?")[0]
        if path == "/js/app.js":
            html = open(os.path.join(ROOT, "js", "app.js"), encoding="utf-8").read()
            mark = 'render(html`<${App} />`'
            assert mark in html, "point d'accroche introuvable"
            body = html.replace(mark, HOOK + mark, 1).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()


def serve():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/" % srv.server_address[1]


# ---------------------------------------------------------------- outils
class Fail(Exception):
    pass


def check(cond, msg):
    if not cond:
        raise Fail(msg)


def near(a, b, eps=0.005):
    return a is not None and b is not None and abs(a - b) < eps


class App:
    """Une page Pécule neuve (données vides), à l'heure de NOW."""

    def __init__(self, browser, url, view=MOBILE, dark=False, now=None):
        self.ctx = browser.new_context(viewport=view, color_scheme="dark" if dark else "light", service_workers="block", accept_downloads=True)
        self.pg = self.ctx.new_page()
        self.errors = []
        self.pg.on("pageerror", lambda e: self.errors.append("Erreur JS : %s" % e))
        self.pg.on("console", lambda m: m.type == "error" and not self.external(m) and self.errors.append("Console : %s" % m.text))
        self.base = url
        self.pg.clock.install(time=now or NOW)
        self.pg.goto(url)
        self.pg.wait_for_timeout(1200)

    def external(self, m):
        """Ressources extérieures (polices web) : sans objet dans les tests hors ligne."""
        u = (m.location or {}).get("url", "")
        return "Failed to load resource" in m.text and not u.startswith(self.base)

    def js(self, body, arg=None):
        return self.pg.evaluate("(arg) => { const D = window.__dbg; %s }" % body, arg)

    def wait(self, ms=400):
        self.pg.wait_for_timeout(ms)

    def import_ic(self, path, pending=True, joint=None):
        self.pg.click("text=Importer depuis iCompta")
        self.pg.set_input_files(".wiz input[type=file] >> nth=0", path)
        self.wait(2500)
        if not pending:
            self.pg.locator(".wiz").get_by_text("Seulement les opérations créées et prévues").click()
            self.wait(2500)
        # question « Un de ces comptes est-il un compte joint ? » : le Joint du fichier fictif, aucun sinon
        if joint is None:
            joint = ["Joint"] if path == FICTIF else []
        for n in joint:
            self.pg.locator('.wiz [role=group][aria-labelledby=ic-joint]').get_by_role("button", name=n, exact=True).click()
            self.wait(200)
        self.pg.click('.wgo:has-text("Importer")')
        self.wait(4500)
        self.dismiss()

    def dismiss(self):
        if self.pg.locator(".undobar button[aria-label]").count():
            self.pg.click(".undobar button[aria-label]")
        if self.pg.locator("text=Plus tard").count():
            self.pg.click("text=Plus tard")
        self.wait(200)

    def acc_id(self, name):
        return self.js("return Object.values(D.A().acc).find(a => a.name === arg)?.id || null;", name)

    def pick(self, name):
        # v140 : l'accueil n'a plus de menu, le compte se choisit en touchant son cercle (ailleurs : menu « Choisir un compte »)
        if not self.pg.locator(".accpill").count():
            self.pg.evaluate("location.hash = '#comptes'")
            self.wait(400)
            i = self.acc_id(name)
            if self.pg.locator('main .hbig[data-acc="%s"]' % i).count():
                return
            self.pg.click('main .hsm[data-acc="%s"]' % i)
            self.wait(500)
            return
        self.pg.click(".accpill")
        self.pg.click('.sheet .row:has-text("%s")' % name)
        self.wait(500)

    def body(self):
        return self.pg.inner_text("body")

    def no_errors(self, where=""):
        errs = [e for e in self.errors if "favicon" not in e]
        self.errors.clear()
        check(not errs, "%s %s" % (where, " | ".join(errs[:3])))
        body = self.body()
        bad = BAD_TEXT.search(body) or STANDALONE_TEXT.search(body)
        check(not bad, "%s texte suspect à l'écran : « %s »" % (where, body[max(0, bad.start() - 60):bad.end() + 40].replace("\n", " ") if bad else ""))

    def projected(self, dates):
        """Solde projeté de chaque compte à chaque date (opérations + prévisions de Pécule)."""
        return self.js("""const out = {};
          for (const a of D.accList(true)) out[a.name] = arg.map(d => { const occ = D.occurrences(d);
            return Math.round((D.balance(a.id, {upTo: d}) + occ.filter(o => o.date <= d).reduce((s, o) => s + D.amtFor(o, a.id), 0)) * 100) / 100; });
          return out;""", dates)

    def close(self):
        self.ctx.close()


# ---------------------------------------------------------------- tests
TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


def fixture_truth():
    f, names = fixture_icompta.build(FICTIF)
    return fixture_icompta.truth(f, names, DATES)


@test
def import_fictif_soldes(br, url):
    """Import (opérations en cours) : soldes projetés de chaque compte = iCompta, à 5 dates."""
    want = fixture_truth()
    a = App(br, url)
    a.import_ic(FICTIF)
    got = a.projected(DATES)
    for acc, v in want.items():
        check(got.get(acc) is not None, "compte %s absent" % acc)
        for d, x, y in zip(DATES, got[acc], v):
            check(near(x, y), "%s au %s : Pécule %s, iCompta %s" % (acc, d, x, y))
    a.no_errors("après import")
    a.close()


@test
def import_fictif_historique(br, url):
    """Import complet (avec l'historique) : mêmes soldes projetés."""
    want = fixture_truth()
    a = App(br, url)
    a.import_ic(FICTIF, pending=False)
    got = a.projected(DATES)
    for acc, v in want.items():
        for d, x, y in zip(DATES, got[acc], v):
            check(near(x, y), "%s au %s : Pécule %s, iCompta %s" % (acc, d, x, y))
    a.close()


@test
def import_fictif_details(br, url):
    """Échéances (annuelle, limitée), prévue passée, annulée, ponctuelle, catégories mixtes."""
    a = App(br, url)
    a.import_ic(FICTIF)
    sch = a.js("return Object.values(D.A().sch).map(s => ({name: s.name, next: s.next, left: s.left, freq: s.freq}));")
    by = {s["name"]: s for s in sch}
    check("Assurance habitation" in by and by["Assurance habitation"]["next"] == "2027-03-10", "assurance annuelle : %s" % by.get("Assurance habitation"))
    check(by.get("Électroménager", {}).get("next") == "2026-12-20" and by["Électroménager"].get("left") == 2, "échéance limitée : %s" % by.get("Électroménager"))
    check(by.get("Cantine", {}).get("next") == "2026-12-03", "cantine : %s" % by.get("Cantine"))
    tx = a.js("return Object.values(D.A().tx).map(t => ({name: t.name, date: t.date, st: t.st, amount: t.amount}));")
    check(any(t["name"] == "Cantine" and t["date"] == "2026-11-03" and t["st"] == "saisie" for t in tx), "cantine du 3 nov. (prévue passée) non reprise à valider")
    check(not any(t["name"] == "Erreur annulée" for t in tx), "opération annulée importée")
    check(any(t["name"] == "Impôts" and t["date"] == "2027-01-15" and t["st"] == "prevue" for t in tx), "opération ponctuelle prévue absente ou pas « prévue »")
    check(not any(re.search(r"\(.*\d\d/\d\d/\d{4} - ", t["name"]) for t in tx), "ligne de projection de budget importée")
    ty = a.js("return D.cats().map(c => c.type);")
    check("both" in ty, "catégories mixtes absentes")
    a.close()


def check_budgets(a, path, until="2027-02-28"):
    """Reste de chaque ligne de budget = ligne de projection créée par iCompta (« Courses (Courses, 01/11/2026 - 30/11/2026) »)."""
    db = sqlite3.connect(path)
    proj = {}
    for name, date, amt in db.execute("select t.name, t.date, s.amount from ICTransaction t join ICTransactionSplit s on s.\"transaction\"=t.ID where t.status='ICTransactionStatus.PlannedStatus' and t.name like '% - %/%/%)' and t.date<=?", (until,)):
        m = re.match(r"(.*?) \((.*), (\d\d)/(\d\d)/(\d{4}) - (\d\d)/(\d\d)/(\d{4})\)$", name.strip())
        if m:
            k = (m.group(2).strip(), date)
            proj[k] = round(proj.get(k, 0) - float(amt), 2)
    check(proj, "aucune ligne de projection de budget dans le fichier")
    mids = sorted({d[:8] + "15" for _, d in proj})
    got = a.js("""const out = {}; for (const l of Object.values(D.A().bud)) { if (l.income) continue;
        for (const d of arg) { const x = D.lineAt(l, d); if (x) { const k = (D.A().cat[l.cat]?.name || '') + '|' + x.pe; out[k] = Math.round(((out[k] || 0) + Math.max(0, x.rest)) * 100) / 100; } } } return out;""", mids)
    for (cat, date), v in proj.items():
        x = got.get("%s|%s" % (cat, date))
        check(near(x, v), "budget %s, période finissant le %s : reste Pécule %s, iCompta %s" % (cat, date, x, v))


@test
def budgets_reste(br, url):
    """Reste de chaque budget (nov. à févr.) = projection d'iCompta."""
    a = App(br, url)
    a.import_ic(FICTIF)
    check_budgets(a, FICTIF)
    a.close()


def check_cards(a, n=None):
    cards = a.js("""return D.accList(true).filter(c => c.type === 'carte').map(c => { const n = D.cardNext(c), p = D.cardPending(c.id);
        return {name: c.name, nx: n && n.amt, cut: n && n.cut, val: D.balance(c.id, {cleared: true}), pend: p.amt, enc: D.balance(c.id), atCut: n ? D.balance(c.id, {upTo: n.cut}) : null}; });""")
    check(n == 0 or cards and (n is None or len(cards) == n), "cartes : %s" % cards)
    occ_cut = {c["name"]: a.js("""const c = D.accList(true).find(x => x.name === arg), n = D.cardNext(c);
        return Math.round((D.balance(c.id, {upTo: n.cut}) + D.occurrences(n.cut).filter(o => o.date <= n.cut).reduce((s, o) => s + D.amtFor(o, c.id), 0)) * 100) / 100;""", c["name"]) for c in cards}
    for c in cards:
        check(near(c["nx"], -occ_cut[c["name"]]), "%s : prochain débit %s ≠ encours à la clôture %s" % (c["name"], c["nx"], -occ_cut[c["name"]]))
        check(near(-c["val"] + c["pend"] + (c["nx"] + c["enc"]), c["nx"]), "%s : validé %s + à valider %s + prévus ≠ %s" % (c["name"], -c["val"], c["pend"], c["nx"]))
        a.js("D.NAV.push({v: 'acc', id: arg});", a.acc_id(c["name"])); a.wait(500)  # v140 : les cartes ne sont plus sur l'accueil
        t = a.pg.inner_text("main section")
        check(("%.2f" % c["nx"]).replace(".", ",") in t.replace(" ", "").replace(" ", ""), "%s : montant du prochain débit absent de la page de la carte" % c["name"])
    a.js("D.NAV.tab('prev')"); a.wait(500)
    a.pg.click(".accpill")
    t = a.pg.inner_text(".sheet")
    for c in cards:
        check(("%.2f" % abs(c["val"])).replace(".", ",") in re.sub(r"[\s\u202f\xa0]", "", t), "%s : solde validé absent du choix du compte (v132)" % c["name"])
    a.pg.keyboard.press("Escape")
    a.js("try { D.SHEET.close(); } catch (e) {}")
    a.no_errors("cartes")


@test
def cartes_coherence(br, url):
    """Cartes : validé + à valider + prévus = prochain débit ; même montant sur l'accueil et dans le choix du compte."""
    a = App(br, url)
    a.import_ic(FICTIF)
    check_cards(a, 3)
    a.close()


def all_screens(a):
    """Ouvre tous les écrans et toutes les fenêtres ; vérifie l'absence d'erreur et de texte suspect."""
    ids = a.js("""const one = k => Object.values(D.A()[k])[0]?.id || null;
      const tx = Object.values(D.A().tx).find(t => !t.kind && (t.splits || []).length);
      const b = D.budgets(true)[0], l = Object.values(D.A().bud)[0], s = Object.values(D.A().sch)[0];
      return {acc: D.accList()[0].id, card: D.accList(true).find(c => c.type === 'carte')?.id, tx: tx?.id, bdg: b?.id, line: l?.id, sch: s?.id, cat: one('cat')};""")
    pg = a.pg
    for tab in ["comptes", "budgets", "prev", "mes", "echeancier", "analyses"]:
        pg.evaluate("location.hash = '#%s'" % tab)
        a.wait(600)
        a.no_errors("onglet %s" % tab)
    views = [{"v": "settings"}, {"v": "sim"}, {"v": "cats"}, {"v": "rules"}, {"v": "people"}, {"v": "data"}, {"v": "prefs"}, {"v": "hidden"}, {"v": "accList"},
             {"v": "health"}, {"v": "hist"}, {"v": "joint"}, {"v": "close"}, {"v": "acc", "id": ids["acc"]}, {"v": "prev", "id": ids["acc"]}, {"v": "acc", "id": ids["card"]},
             {"v": "budget", "id": ids["bdg"]}, {"v": "line", "id": ids["line"]}, {"v": "bdgSet", "id": ids["bdg"]}, {"v": "bdgOpt", "id": ids["bdg"]}, {"v": "allTx"}, {"v": "stmts", "id": ids["acc"]},
             {"v": "catTx", "cat": ids["cat"], "k": "2026-11", "months": ["2026-10", "2026-11"]},
             {"v": "repCats"}, {"v": "repMonths"}, {"v": "repMine"}, {"v": "repRanger", "k": "2026-11"}]
    for v in views:
        a.js("D.NAV.push(arg);", v)
        a.wait(500)
        a.no_errors("écran %s" % v["v"])
        a.js("D.NAV.pop();")
        a.wait(250)
    sheets = [{"type": "quick"}, {"type": "op", "kind": "tx"}, {"type": "op", "kind": "sch"}, {"type": "op", "kind": "tx", "src": "TX"}, {"type": "op", "kind": "sch", "src": "SCH"},
              {"type": "accPick"}, {"type": "half"}, {"type": "icImport"}, {"type": "import"}, {"type": "acc"}, {"type": "accActions", "id": ids["acc"]},
              {"type": "reconcile", "id": ids["acc"]}, {"type": "bdg"}, {"type": "bWhat", "budget": ids["bdg"]}, {"type": "bEach", "budget": ids["bdg"]}, {"type": "bWhen", "ids": [ids["line"]]}, {"type": "bWhen", "ids": [ids["line"]], "x": True}, {"type": "bRest", "budget": ids["bdg"]}, {"type": "bWarn", "budget": ids["bdg"]}, {"type": "line", "budget": ids["bdg"]},
              {"type": "line", "id": ids["line"]}, {"type": "amt", "line": ids["line"]}, {"type": "fillAvg", "budget": ids["bdg"]}, {"type": "cash"}, {"type": "reset", "id": ids["acc"]},
              {"type": "simhyp", "t": "add"}, {"type": "simhyp", "t": "del"}, {"type": "simedit", "kind": "newsch"}, {"type": "simedit", "kind": "newbud"}, {"type": "simhyp", "t": "chg"}, {"type": "simfind", "need": 500, "rec": True, "until": "2027-06-01", "hyps": []}, {"type": "jointSetup"}, {"type": "schedImport"}, {"type": "cat"}, {"type": "cat", "id": ids["cat"]}, {"type": "rule"}, {"type": "per"},
              {"type": "schDetail", "id": ids["sch"], "aid": ids["acc"]}, {"type": "export", "ids": [ids["acc"]]}, {"type": "catpick"}, {"type": "archive", "id": ids["acc"]}]
    for s in sheets:
        a.js("""const s = {...arg}; if (s.src === 'TX') s.src = D.A().tx[%s]; if (s.src === 'SCH') s.src = D.A().sch[%s]; D.SHEET.open(s);""" % (json.dumps(ids["tx"]), json.dumps(ids["sch"])), s)
        a.wait(450)
        a.no_errors("fenêtre %s" % s["type"])
        a.pg.keyboard.press("Escape")
        a.js("try { D.SHEET.close && D.SHEET.close(); } catch (e) {}")
        a.wait(250)


@test
def ecrans_iphone(br, url):
    """Tous les écrans et fenêtres sur iPhone (clair) : aucune erreur, aucun NaN, pas de débordement horizontal."""
    a = App(br, url)
    a.import_ic(FICTIF)
    all_screens(a)
    for tab in ["comptes", "budgets", "prev", "mes", "echeancier", "analyses"]:
        a.pg.evaluate("location.hash = '#%s'" % tab)
        a.wait(400)
        w = a.pg.evaluate("(() => { const e = document.getElementById('app'); return Math.max(document.documentElement.scrollWidth - innerWidth, e.scrollWidth - e.clientWidth); })()")
        check(w <= 1, "onglet %s : déborde de %d px en largeur" % (tab, w))
    a.close()


@test
def ecrans_mac_sombre(br, url):
    """Tous les écrans et fenêtres sur grand écran, thème sombre."""
    a = App(br, url, view=DESKTOP, dark=True)
    a.import_ic(FICTIF)
    check(a.pg.locator(".side-brand").is_visible(), "menu latéral absent sur grand écran")
    all_screens(a)
    a.close()


def qk_open(a, typ="Dépense"):
    """v137 : le + demande d'abord le type (typ=None : on reste sur ce choix)."""
    a.pg.click('[aria-label="Saisir"]')
    a.wait(300)
    if typ:
        a.pg.locator(".wiz .qk-kinds button", has_text=typ).click()
        a.wait(300)


def qk_type(a, text):
    """v96 : le + se remplit en écrivant dans le grand champ."""
    a.pg.fill(".wiz .qk-tw textarea", text)
    a.wait(250)


def qk_tok(a, k):
    """Ouvre la pastille k du + (amt, name, cat, acc, to, date) si elle ne l'est pas déjà."""
    t = a.pg.locator('.wiz .qk-tok[data-k="%s"]' % k)
    check(t.count() == 1, "pastille %s absente du + : %s" % (k, a.pg.locator(".wiz .qk-toks").all_inner_texts()))
    if " on" not in " " + (t.get_attribute("class") or ""):
        t.click()
        a.wait(200)


def qk_mode(a, typ):
    """v137 : « ‹ Type », puis Dépense, Revenu ou Virement (le texte est gardé entre dépense et revenu)."""
    a.pg.locator(".wiz .qk-top button", has_text="Type").click()
    a.wait(200)
    a.pg.locator(".wiz .qk-kinds button", has_text=typ).click()
    a.wait(300)


def wizard(a, typ, amount, cat=None, acc=None, to=None):
    """Bouton + (v96, « Écris, c'est tout ») : le montant écrit, puis le type, le compte, la catégorie ou le compte d'arrivée par les pastilles, puis Enregistrer."""
    qk_open(a, typ)
    if typ == "Virement":
        a.pg.fill("#qt-amt", amount)
        a.pg.locator('.wiz [aria-label="Depuis"]').get_by_role("button", name=acc, exact=True).click()
        a.pg.locator('.wiz [aria-label="Vers"] .chip', has_text=to).first.click()
        a.wait(200)
        a.pg.click('.wgo:has-text("Enregistrer")')
        a.wait(700)
        return
    qk_type(a, amount)
    if acc:
        qk_acc(a, acc)
    if cat:
        qk_cat(a, cat)
    a.pg.click('.wgo:has-text("Enregistrer")')
    a.wait(700)


def qk_acc(a, name=None, value=None):
    """Compte du + : la pastille du compte, puis le compte ; tous les comptes y sont, dans l'ordre des comptes."""
    if value:
        name = a.js("return D.A().acc[arg].name;", value)
    qk_tok(a, "acc")
    a.pg.locator('.wiz [aria-label="Compte"]').get_by_role("button", name=name, exact=True).click()
    a.wait(200)


def qk_cat(a, name):
    """Catégorie du + : la pastille de la catégorie, puis parmi les pastilles, sinon dans « Toutes › »."""
    qk_tok(a, "cat")
    chips = a.pg.locator('.wiz [aria-label="Catégories"] .chip', has_text=name)
    if chips.count():
        chips.first.click()
    else:
        a.pg.locator(".wiz .qk-h button", has_text="Toutes").click()
        a.wait(300)
        g = a.pg.locator(".wiz .fpgrid .catbtn", has_text=name)
        check(g.count() > 0, "catégorie %s introuvable dans le +" % name)
        g.first.click()
    a.wait(250)


@test
def saisie_assistant(br, url):
    """Bouton + : dépense, revenu, virement ; catégorie, compte, soldes."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    b0 = a.js("return D.balance(arg);", j)
    wizard(a, "Dépense", "23", cat="Courses", acc="Joint")
    t = a.js("return Object.values(D.A().tx).find(t => t.amount === -23);")
    check(t and t["account"] == j, "dépense non enregistrée sur le Joint : %s" % t)
    cname = a.js("return D.A().cat[arg]?.name;", (t["splits"] or [{}])[0].get("cat"))
    check(cname == "Courses", "catégorie enregistrée : %s" % cname)
    check(near(a.js("return D.balance(arg);", j), b0 - 23), "solde du Joint non mis à jour")
    wizard(a, "Revenu", "100", cat="Salaire", acc="Courant")
    check(a.js("return !!Object.values(D.A().tx).find(t => t.amount === 100 && t.splits?.[0]?.cat);"), "revenu non enregistré avec sa catégorie")
    c, l = a.acc_id("Courant"), a.acc_id("Livret")
    bc, bl = a.js("return D.balance(arg);", c), a.js("return D.balance(arg);", l)
    wizard(a, "Virement", "50", acc="Courant", to="Livret")
    check(near(a.js("return D.balance(arg);", c), bc - 50) and near(a.js("return D.balance(arg);", l), bl + 50), "virement Courant → Livret mal enregistré")
    a.no_errors("saisie")
    a.close()


@test
def saisie_une_page(br, url):
    """v96 (maquette A « Écris, c'est tout ») : un grand champ ; v137 : à l'ouverture le type, puis Enregistrer grisé ;
    les mots compris se colorent ; « Pécule a compris » en pastilles,
    chacune se change en la touchant ; compte proposé = le premier dans l'ordre des comptes ; virement sans compte d'arrivée grisé ;
    « Plus d'options » reprend la saisie ; un libellé connu tapé sans montant se propose ; deux lignes = deux opérations."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    cb, cid = a.acc_id("Carte Perso"), a.js("return D.cats().find(c => c.name === 'Courses').id;")
    a.js("""const t0 = Date.parse(D.today()); D.Store.bulk([0, 6, 13, 20, 27, 34, 41, 48].map((d, i) => ['put', {k: 'tx', id: 'tx_qk' + i, account: arg[0], date: new Date(t0 - d * 864e5).toISOString().slice(0, 10),
      name: 'Primeur test', amount: i ? -8.4 : -11.2, splits: [{cat: arg[1], amount: i ? -8.4 : -11.2}], st: 'saisie', pay: 'cb'}]));""", [cb, cid])
    a.wait(300)
    today = a.js("return D.today();")
    qk_open(a, None)
    check(pg.locator(".wiz .qk-t").inner_text() == "Nouvelle opération" and [x.split("\n")[0] for x in pg.locator(".wiz .qk-kinds button").all_inner_texts()] == ["Dépense", "Revenu", "Virement", "Échéance"], "types à l'ouverture : %s" % pg.locator(".wiz").inner_text())
    pg.locator(".wiz .qk-kinds button", has_text="Dépense").click(); a.wait(300)
    check(pg.locator(".wgo").is_disabled() and "Encore une fois" not in pg.locator(".wiz").inner_text(), "Enregistrer actif sans rien d'écrit, ou habitudes encore là")
    check(pg.locator(".wiz .qk-tw textarea").count() == 1 and pg.locator(".wiz .qk-toks").count() == 0, "champ absent ou pastilles déjà là")
    toks = lambda: [x.replace("\u00a0", " ").replace("\u202f", " ").strip() for x in pg.locator(".wiz .qk-toks .qk-tok").all_inner_texts()]
    pg.fill(".wiz .qk-tw textarea", "Primeur test 11,20"); a.wait(300)
    got = toks()
    check(got[:3] == ["−11,20 €", "Primeur test", "Courses"] and got[4] == "Aujourd'hui", "habitude puis montant : %s" % got)
    marks = pg.locator(".wiz .qk-hl mark").all_inner_texts()
    check("11,20" in marks and "Primeur test" in marks, "mots compris non colorés : %s" % marks)
    qk_tok(a, "amt")
    pg.fill("#qk-amt", "9,90")
    qk_acc(a, "Carte Perso")
    check("9,90" in pg.locator(".wgo").inner_text(), "montant absent du bouton : %r" % pg.locator(".wgo").inner_text())
    pg.click('.wgo:has-text("Enregistrer")'); a.wait(700)
    t = a.js("return Object.values(D.A().tx).filter(t => t.name === 'Primeur test' && t.amount === -9.9);")
    check(len(t) == 1 and t[0]["account"] == cb and t[0]["splits"][0]["cat"] == cid and t[0]["date"] == today, "dépense enregistrée : %s" % t)
    # v92 : compte proposé = le premier dans l'ordre des comptes ; tous les comptes en pastilles, dans cet ordre
    order = a.js("return D.accList().filter(x => x.type !== 'pret').map(x => x.name);")
    qk_open(a)
    qk_type(a, "Essai 5")
    check(toks()[3] == order[0], "compte proposé : %s (attendu %s)" % (toks(), order[0]))
    qk_tok(a, "acc")
    got = pg.locator('.wiz [aria-label="Compte"] .chip').all_inner_texts()
    check(got == order, "comptes du + : %s (attendu %s)" % (got, order))
    # virement : compte d'arrivée à choisir, Enregistrer grisé sans lui
    qk_mode(a, "Virement")
    pg.fill("#qt-amt", "5"); a.wait(200)
    check(pg.locator(".wiz .qk-t").inner_text() == "Nouveau virement" and pg.locator(".wiz .qk-cr.miss").count() == 2, "virement sans ses deux catégories facultatives")
    check(pg.locator(".wgo").is_disabled(), "virement enregistrable sans compte d'arrivée")
    # Plus d'options : la fiche complète reprend la saisie
    qk_mode(a, "Dépense")
    qk_type(a, "Fleurs test 20")
    qk_cat(a, "Divers")
    pg.locator(".wiz .qk-foot button", has_text="Plus d'options").click(); a.wait(500)
    sh = pg.locator(".sheet").last
    got = [sh.locator("#op-amt").input_value(), sh.locator("#op-name").input_value(), "Divers" in sh.locator("#op-cat").inner_text(), pg.locator(".wiz").count()]
    check(got == ["20", "Fleurs test", True, 0], "« Plus d'options » sans la saisie : %s" % got)
    a.js("D.SHEET.close()"); a.wait(300)
    # v97 : un libellé connu se propose dans la barre dès les premières lettres, sans montant
    qk_open(a)
    qk_type(a, "Prim")
    bar = pg.locator('.wiz [aria-label="Propositions"] .qk-sg', has_text="Primeur test")
    check(bar.count() == 1 and "€" not in pg.locator(".wiz .qk-sgb").inner_text(), "barre de propositions : %r" % (pg.locator(".wiz .qk-sgb").inner_text() if pg.locator(".wiz .qk-sgb").count() else ""))
    bar.click(); a.wait(400)
    got = [pg.input_value(".wiz .qk-tw textarea"), toks()[:3]]
    check(got[0] == "Primeur test ", "libellé connu tapé : %s" % got)
    qk_type(a, "Primeur test 3")
    check(toks()[1:3] == ["Primeur test", "Courses"], "libellé connu puis montant : %s" % toks())
    # deux lignes : deux opérations
    qk_type(a, "Pain test 1,20\nJournal test 2,50")
    check(pg.locator(".wiz .qk-mr").count() == 2 and "Enregistrer les 2" in pg.locator(".wgo").inner_text(), "deux lignes : %s" % pg.locator(".wiz").inner_text())
    pg.click(".wgo"); a.wait(700)
    got = a.js("return Object.values(D.A().tx).filter(t => /test$/.test(t.name) && t.date === D.today() && t.name !== 'Primeur test').map(t => [t.name, t.amount]).sort();")
    check(got == [["Journal test", -2.5], ["Pain test", -1.2]], "deux lignes enregistrées : %s" % got)
    a.no_errors("une page")
    a.close()


@test
def saisie_sans_flash(br, url):
    """v138 : en passant d'un écran de saisie à l'autre (type choisi, « ‹ Type »), l'accueil n'apparaît jamais derrière, même une image."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    qk_open(a, None)

    def vu(geste):
        pg.evaluate("""() => { const N = window.__seen = []; window.__rec = true;
          const f = () => { if (!window.__rec) return; let t = 1; document.querySelectorAll('.wiz').forEach(e => { t *= 1 - Number(getComputedStyle(e).opacity); });
            N.push(Math.round(t * 100)); requestAnimationFrame(f); }; requestAnimationFrame(f); }""")
        a.wait(60); geste(); a.wait(450)
        return pg.evaluate("() => { window.__rec = false; return window.__seen; }")
    for typ in ("Dépense", "Revenu", "Virement", "Échéance"):
        n = vu(lambda: pg.locator(".wiz .qk-kinds button", has_text=typ).click())
        check(pg.locator(".wiz .qk-kinds").count() == 0, "%s : l'écran ne s'ouvre pas" % typ)
        check(len(n) > 5 and max(n) == 0, "+ › %s : l'accueil se voit derrière (%s)" % (typ, n))
        n = vu(lambda: pg.locator(".wiz .qk-top button", has_text="Type").click())
        check(pg.locator(".wiz .qk-kinds").count() == 1, "%s : « ‹ Type » ne revient pas au choix" % typ)
        check(len(n) > 5 and max(n) == 0, "%s › « ‹ Type » : l'accueil se voit derrière (%s)" % (typ, n))
    a.no_errors("saisie sans flash")
    a.close()


@test
def saisie_type_dabord(br, url):
    """v137 : le type d'abord. « ‹ Type » garde le texte ; le type choisi prime sur le texte ; virement avec une catégorie facultative de chaque côté
    (l'arrivée n'est jamais remplie d'office), même chose pour une échéance ; « Partage » seulement sur le compte joint, jamais coché d'avance."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    c, j, l = a.acc_id("Courant"), a.acc_id("Joint"), a.acc_id("Livret")
    cats = a.js("return Object.fromEntries(D.cats().map(c => [c.name, c.id]));")
    last = lambda v, k="tx": a.js("return Object.values(D.A()[arg[1]]).find(t => t.amount === arg[0]);", [v, k])
    def pick(sel, name):
        pg.click(sel); a.wait(250)
        pg.locator(".wiz .fpgrid .catbtn", has_text=name).first.click(); a.wait(250)
    def shot(n):
        a.wait(2600)  # le message « enregistré » a disparu
        for th in ("light", "dark"):
            a.js("document.documentElement.dataset.theme = arg;", th); a.wait(150)
            pg.screenshot(path=os.path.join(OUT, "type-%s-%s.png" % (n, th)))
        a.js("document.documentElement.dataset.theme = 'light';")
    qk_open(a, None); shot("ouverture")
    pg.locator(".wiz .qk-kinds button", has_text="Dépense").click(); a.wait(300)
    qk_type(a, "Essai type 31")
    qk_mode(a, "Revenu")
    check(pg.input_value(".wiz .qk-tw textarea") == "Essai type 31" and pg.locator(".wiz .qk-t").inner_text() == "Nouveau revenu", "texte perdu en changeant de type")
    pg.click(".wgo"); a.wait(600)
    check(last(31) and last(31)["name"] == "Essai type", "revenu enregistré : %s" % last(31))
    # virement
    qk_open(a, "Virement")
    pg.fill("#qt-amt", "61")
    pg.locator('.wiz [aria-label="Depuis"]').get_by_role("button", name=a.js("return D.A().acc[arg].name;", l), exact=True).click()
    check(pg.locator(".wgo").is_disabled(), "virement sans arrivée enregistrable")
    pg.locator('.wiz [aria-label="Vers"]').get_by_role("button", name=a.js("return D.A().acc[arg].name;", c), exact=True).click()
    pick("#qt-cat", "Loisirs")
    check("Catégorie ?" in pg.inner_text("#qt-cat2"), "catégorie d'arrivée remplie d'office : %s" % pg.inner_text("#qt-cat2"))
    pick("#qt-cat2", "Divers"); shot("virement")
    pg.click(".wgo"); a.wait(600)
    t = last(-61)
    check(t and t["account"] == l and t["splits"] == [{"to": c, "amount": -61, "cat": cats["Loisirs"], "cat2": cats["Divers"]}], "virement à deux catégories : %s" % t)
    # partage : absent hors du joint, jamais coché d'avance
    qk_open(a); qk_type(a, "Panier test 44"); qk_acc(a, value=l)
    check(pg.locator('.wiz [aria-label="Partage"]').count() == 0, "partage proposé hors du compte joint")
    qk_acc(a, value=j)
    got = pg.locator('.wiz [aria-label="Partage"] .chip.on').all_inner_texts()
    check(got == ["Aucun"], "partage coché d'avance : %s / %s" % (got, pg.locator('.wiz').inner_text()))
    pg.locator('.wiz [aria-label="Partage"] .chip', has_text="50/50").click(); a.wait(200); shot("partage")
    pg.click(".wgo"); a.wait(600)
    check(last(-44) and last(-44).get("half") and not last(-44).get("prorata"), "50/50 : %s" % last(-44))
    # prorata activé
    a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', prorata: {on: true, from: arg, name: 'Claire', day: 28, since: '2026-11', incomes: [{from: '2026-11', me: 2000, partner: 1000}]}});", c); a.wait(400)
    check(a.js("return D.prOn();"), "prorata non activé dans le test")
    for typ, v in (("Dépense", -4501), ("Revenu", 4601)):
        qk_open(a, typ); qk_type(a, "Prorata test %d" % abs(v)); qk_acc(a, value=j)
        pg.locator('.wiz [aria-label="Partage"] .chip', has_text="Au prorata").click(); a.wait(200)
        pg.click(".wgo"); a.wait(600)
        check(last(v) and last(v).get("prorata") and not last(v).get("half"), "prorata %s : %s" % (typ, last(v)))
    # « Plus d'options » garde le partage
    qk_open(a); qk_type(a, "Suite test 47"); qk_acc(a, value=j)
    pg.locator('.wiz [aria-label="Partage"] .chip', has_text="50/50").click(); a.wait(200)
    pg.locator(".wiz .qk-foot button").click(); a.wait(500)
    pg.locator(".sheet .btn.pri").last.click(); a.wait(600)
    check(last(-47) and last(-47).get("half"), "« Plus d'options » perd le 50/50 : %s" % last(-47))
    # échéance de virement
    qk_open(a, "Échéance"); shot("echeance")
    pg.locator(".wz .qk-top button", has_text="Type").click(); a.wait(400)
    check(pg.locator(".wiz .qk-kinds").count() == 1, "« ‹ Type » ne revient pas au choix")
    pg.locator(".wiz .qk-kinds button", has_text="Échéance").click(); a.wait(400)
    pg.locator(".wz .wz-wide", has_text="Virement").click(); a.wait(300)
    pg.fill("#sw-amt", "62")
    pg.locator('.wz [aria-label="Depuis"]').get_by_role("button", name=a.js("return D.A().acc[arg].name;", c), exact=True).click()
    pg.locator('.wz [aria-label="Vers"]').get_by_role("button", name=a.js("return D.A().acc[arg].name;", j), exact=True).click()
    pick("#sw-cat", "Loisirs"); pick("#sw-cat2", "Courses")
    pg.locator('.wz [aria-label="Partage"] .chip', has_text="Au prorata").click(); a.wait(200); shot("echeance-virement")
    pg.locator(".wz .wgo").click(); a.wait(300)
    pg.locator('.wz [aria-label="Quel jour"] .chip', has_text="le 15").click()
    pg.locator(".wz .wgo").click(); a.wait(300)
    pg.locator(".wz .wgo").click(); a.wait(600)
    sc = last(-62, "sch")
    check(sc and sc["splits"] == [{"to": j, "amount": -62, "cat": cats["Loisirs"], "cat2": cats["Courses"]}] and sc.get("prorata"), "échéance de virement : %s" % sc)
    a.no_errors("type d'abord")
    a.close()


CAP_TXT = """10:42
Madame Exemple
−212,30 €
Encours au 16 déc. 2026
Historique
Gérer
Débit différé au 04 janvier
LIBRAIRIE DU PORT −14,00 €
Mer. 9 déc. - LYON 2
JEUX DU COIN −3,00 €
Lun. 7 déc.
QUINCAILLERIE BOB −42,10 €
Ven. 4 déc.
FOURNIL MARTIN −6,20 €
Jeu. 3 déc. - NANTES
TAXI.EUO2611291 −23,50 €
Lun. 30 nov.
Débité le 04 décembre
PRIMEUR DES HALLES −9,80 €
Dim. 29 nov.
FOURNIL MARTIN −4,10 €
Ven. 27 nov. - NANTES"""


CAP_HEURE = """HOTEL DU LAC AB1CD2EF
Ven. 11 déc. à 15h18 - Annecy, Haute-Savoie
−120,40 €
>
• En cours
SUMUP ATELIER BOIS
Ven. 11 déc. à 14h02
−18,50 €"""


@test
def capture_heure_en_cours(br, url):
    """v134 : jour suivi de l'heure, ligne « • En cours » (opération ajoutée en « créée », les autres en « validée »), textes copiés dans un
    autre ordre, une seule opération collée dans le +, et un montant manquant signalé au lieu d'être pris à une autre. Données fictives."""
    a = App(br, url, now=dt.datetime(2026, 12, 13, 10, 0))
    a.import_ic(FICTIF)
    pg, cp = a.pg, a.acc_id("Courant")
    rd = lambda t: a.js("const r = parseCapture(arg); return [r.map(x => [x.label, x.amount, x.date, x.pend]), r.miss];", t)
    H, S = ["HOTEL DU LAC AB1CD2EF", -120.4, "2026-12-11", True], ["SUMUP ATELIER BOIS", -18.5, "2026-12-11", False]
    h, s_ = "HOTEL DU LAC AB1CD2EF\nVen. 11 déc. à 15h18 - Annecy, Haute-Savoie\n", "SUMUP ATELIER BOIS\nVen. 11 déc. à 14h02\n"
    for nom, t in (("ligne par ligne", CAP_HEURE), ("en colonnes", h + "• En cours\n" + s_ + "−120,40 €\n>\n−18,50 €"),
                   ("en cours après le montant, colonnes", h + s_ + "−120,40 €\n>\n• En cours\n−18,50 €"),
                   ("ville coupée", CAP_HEURE.replace("Annecy, Haute", "Annecy,\nHaute")),
                   ("ville coupée sans virgule", CAP_HEURE.replace("Haute-Savoie", "Haute\nSavoie"))):
        check(rd(t) == [[H, S], []], "%s : %s" % (nom, rd(t)))
    r = rd("LIBRAIRIE −9,00 €\nMer. 9 déc. - LYON\n" + h + s_ + "−120,40 €\n−18,50 €\nTAXI\nMar. 8 déc.\n−12,00 €")
    check([x[1] for x in r[0]] == [-9, -120.4, -18.5, -12] and not r[1], "mélangé : %s" % r)
    r = rd(h + s_ + "TAXI\nMar. 8 déc.\n−120,40 €\n−18,50 €")
    check(r[0] == [] and len(r[1]) == 3, "montant manquant en colonnes : %s" % r)
    r = rd(h + s_ + "−18,50 €\nTAXI\nMar. 8 déc.\n−12,00 €")
    check([x[0] for x in r[0]] == ["TAXI"] and len(r[1]) == 2, "montant manquant, la suite reste lue : %s" % r)
    # collé dans le +
    qk_open(a); qk_type(a, CAP_HEURE); a.wait(400)
    check(pg.locator(".sheet .cap-row").count() == 2 and pg.locator(".sheet .cap-miss").count() == 0, "liste du + : %d" % pg.locator(".sheet .cap-row").count())
    pg.select_option("#cap-acc", cp); a.wait(300)
    pg.screenshot(path=os.path.join(OUT, "capture-en-cours.png"), full_page=True)
    pg.locator(".sheet .btn.pri").click(); a.wait(600)
    tx = a.js("return Object.values(D.A().tx).filter(t => t.date === '2026-12-11' && [-120.4, -18.5].includes(t.amount)).map(t => [t.amount, t.st]).sort((x, y) => x[0] - y[0]);")
    check(tx == [[-120.4, "saisie"], [-18.5, "pointee"]], "statuts : %s" % tx)
    # encore en cours : rien à faire ; passée à la banque : à valider
    for t, att in ((CAP_HEURE, ["Déjà saisie", "Déjà saisie"]), (CAP_HEURE.replace("• En cours\n", ""), ["Déjà saisie", "À valider"])):
        qk_open(a); qk_type(a, t); a.wait(400)
        acts = pg.locator(".sheet .cap-act").all_inner_texts()
        check(sorted(acts) == sorted(att), "nouvelle capture : %s" % acts)
        pg.locator(".sheet .link").filter(has_text="Annuler").first.click(); a.wait(300)
    # une seule opération, puis un texte incomplet
    qk_open(a); qk_type(a, "TAXI\nMar. 8 déc. à 9h05\n−12,00 €"); a.wait(400)
    check(pg.locator(".sheet .cap-row").count() == 1, "une seule opération collée : liste non ouverte")
    pg.locator(".sheet .link").filter(has_text="Annuler").first.click(); a.wait(300)
    qk_open(a); qk_type(a, h + s_ + "−18,50 €\nTAXI\nMar. 8 déc.\n−12,00 €"); a.wait(400)
    check(pg.locator(".sheet .cap-row").count() == 1 and "HOTEL DU LAC" in pg.locator(".sheet .cap-miss").inner_text(), "opérations laissées de côté non signalées")
    pg.screenshot(path=os.path.join(OUT, "capture-incomplet.png"), full_page=True)
    a.no_errors("capture heure")
    a.close()


@test
def capture_rattraper(br, url):
    """v130 (Nicolas : rattraper une semaine oubliée) : le texte copié d'une capture de la liste des opérations de la banque, collé dans le +,
    ouvre « Rattraper avec une capture » : opérations lues (titres « Débit différé au … », jours sans année, libellé nettoyé), montant validé
    déjà là = « Déjà saisie », opération créée = « À valider » (rapprochée), sinon « Nouvelle » avec nom et catégorie proposés (mémoire des
    captures, puis même libellé déjà saisi) ; un achat que la banque met sur le débit suivant reçoit sa date de débit ; les choix sont retenus.
    Les trois façons de copier (montant sur la ligne, sur la ligne d'après, en colonne) donnent la même liste. Libellés et montants fictifs."""
    for dark in (False, True):
        a = App(br, url, dark=dark, now=dt.datetime(2026, 12, 16, 10, 0))
        a.import_ic(FICTIF)
        pg = a.pg
        cp = a.acc_id("Carte Perso")
        # trois façons de copier le texte
        lines = CAP_TXT.split("\n")
        nxt = "\n".join(re.sub(r" (−[\d,]+ €)$", r"\n\1", l) for l in lines)
        left, right = [], []
        for l in lines:
            m = re.search(r" (−[\d,]+ €)$", l)
            (left.append(l[:m.start()]), right.append(m.group(1))) if m else left.append(l)
        col = "\n".join(left + right)
        res = [a.js("return parseCapture(arg).map(r => [r.label, r.amount, r.date, r.vdebit]);", t) for t in (CAP_TXT, nxt, col)]
        check(len(res[0]) == 7 and res[0] == res[1] == res[2], "trois copies différentes : %s" % res)
        check(res[0][0] == ["LIBRAIRIE DU PORT", -14, "2026-12-09", "2027-01-04"] and res[0][4][:3] == ["TAXI", -23.5, "2026-11-30"] and res[0][5][3] == "2026-12-04",
              "lecture : %s" % res[0])
        # déjà là : une validée (9 déc., 14,00) et une créée (4 déc., 42,10) ; mémoire d'une capture précédente pour « JEUX DU COIN »
        cat = a.js("return Object.values(D.A().cat).find(c => !c.parent && c.name)?.id;")
        a.js("""const [cp, cat] = arg; D.Store.bulk([
          ["put", {k: "tx", id: "tx_cap1", account: cp, date: "2026-12-09", name: "Livres", amount: -14, splits: [{cat: null, amount: -14}], st: "pointee"}],
          ["put", {k: "tx", id: "tx_cap2", account: cp, date: "2026-12-05", name: "Bricolage", amount: -42.1, splits: [{cat: null, amount: -42.1}], st: "saisie"}],
          ["put", {...D.S(), k: "set", id: "set_main", capMap: {"jeux du coin": {name: "Loto", cat}}}]]);""", [cp, cat])
        a.wait(300)
        n0 = a.js("return Object.keys(D.A().tx).length;")
        qk_open(a, None)
        check(pg.locator(".wiz .qk-cap").count() == 1, "pas de « Rattraper plusieurs jours » dans le + vide")
        pg.screenshot(path=os.path.join(OUT, "capture-plus-%s.png" % ("sombre" if dark else "clair")), full_page=True)
        pg.locator(".wiz .qk-kinds button", has_text="Dépense").click(); a.wait(300)
        qk_type(a, CAP_TXT)
        a.wait(400)
        check(pg.locator(".sheet .cap-row").count() == 7, "liste : %d lignes" % pg.locator(".sheet .cap-row").count())
        check("LYON 2" in pg.locator(".sheet .cap-bank").first.inner_text(), "ville : %r" % pg.locator(".sheet .cap-bank").first.inner_text())
        pg.select_option("#cap-acc", cp); a.wait(300)
        acts = pg.locator(".sheet .cap-act").all_inner_texts()
        check(acts.count("Déjà saisie") == 1 and acts.count("À valider") == 1 and acts.count("Nouvelle") == 5, "étiquettes : %s" % acts)
        names = [pg.locator(".sheet .cap-name").nth(i).input_value() for i in range(pg.locator(".sheet .cap-name").count())]
        check("Loto" in names and "Taxi" in names and "Fournil Martin" in names, "noms proposés : %s" % names)
        check("Primeur des Halles" in names, "petits mots en minuscules : %s" % names)
        pg.locator(".sheet .cap-name").nth(names.index("Fournil Martin")).fill("Fournil")  # 1re ligne « FOURNIL MARTIN » (3 déc.)
        pg.screenshot(path=os.path.join(OUT, "capture-%s.png" % ("sombre" if dark else "clair")), full_page=True)
        pg.locator(".sheet .btn.pri").click(); a.wait(600)
        tx = a.js("return Object.values(D.A().tx).filter(t => t.account === arg && t.date >= '2026-11-27').map(t => [t.name, t.amount, t.date, t.vdate || null, t.st, t.splits[0].cat || null]);", cp)
        check(a.js("return Object.keys(D.A().tx).length;") == n0 + 5, "opérations ajoutées : %s" % (a.js("return Object.keys(D.A().tx).length;") - n0))
        check(a.js("return D.A().tx.tx_cap2.st;") == "pointee", "l'opération créée n'a pas été validée")
        taxi = [t for t in tx if t[0] == "Taxi"]
        check(taxi and taxi[0][3] and taxi[0][3] > "2026-11-30", "achat du 30 nov. sur le débit de janvier sans date de débit : %s" % taxi)
        check(any(t[0] == "Loto" and t[5] == cat for t in tx), "mémoire du libellé non reprise : %s" % tx)
        mem = a.js("return D.S().capMap || {};")
        check(mem.get("fournil martin", {}).get("name") == "Fournil", "choix non retenu : %s" % mem)
        # v131 : collé à la main dans le cadre de « Rattraper plusieurs jours » (le bouton Coller peut être refusé par l'iPhone),
        # texte copié en colonnes comme chez Nicolas (libellés et jours, puis montants, avec des « > » entre), sans titre de débit
        qk_open(a, None); pg.locator(".wiz .qk-cap").click(); a.wait(400)
        check(pg.locator(".sheet .cap-paste").count() == 1, "pas de cadre pour coller")
        pg.screenshot(path=os.path.join(OUT, "capture-coller-%s.png" % ("sombre" if dark else "clair")), full_page=True)
        pg.locator(".sheet .qk-pst").click(); a.wait(300)
        check(pg.locator(".sheet .cap-paste").count() == 1, "le cadre disparaît quand le presse-papiers est refusé")
        colx = "\n".join([l for l in left if not re.match(r"^(\d|Madame|Encours|Historique|Gérer|Débit)", l)] + right[:2] + [">"] + right[2:5] + [">"] + right[5:])
        pg.locator(".sheet .cap-paste").fill(colx); a.wait(400)
        check(pg.locator(".sheet .cap-row").count() == 7 and pg.locator(".sheet .cap-paste").count() == 0, "collé à la main : %d lignes" % pg.locator(".sheet .cap-row").count())
        check(pg.input_value("#cap-acc") == cp, "compte de la dernière capture non repris : %s" % pg.input_value("#cap-acc"))
        acts = pg.locator(".sheet .cap-act").all_inner_texts()
        check(all(x == "Déjà saisie" for x in acts), "collé à la main, déjà là : %s" % acts)
        pg.locator(".sheet .link").filter(has_text="Annuler").first.click(); a.wait(300)
        # une seconde capture identique : tout est déjà là
        qk_open(a); qk_type(a, CAP_TXT); a.wait(400); pg.select_option("#cap-acc", cp); a.wait(300)
        acts = pg.locator(".sheet .cap-act").all_inner_texts()
        check(all(x == "Déjà saisie" for x in acts), "seconde capture : %s" % acts)
        a.no_errors("capture" + (" sombre" if dark else ""))
        a.close()


@test
def saisie_propositions(br, url):
    """v97 (maquette A « la barre propose la suite ») : dans le champ du +, une barre propose dès la 1re lettre les mots déjà utilisés
    (libellés, comptes, cartes, catégories, jours), jamais de montant ; après le montant, ce qui manque : « Pour quoi ? », « Payé avec ? »
    (tous les comptes, le proposé en premier), « Quand ? » ; un toucher écrit le mot dans le champ ; « … carte p » → la carte remplace « carte » ;
    après « vers » : les comptes seulement ; « Autre date… » ouvre la date. Enregistré seulement au bouton."""
    a = App(br, url, now=dt.datetime(2026, 12, 1, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    j, cp, l = a.acc_id("Joint"), a.acc_id("Carte Perso"), a.acc_id("Livret")
    jn, cpn, ln = [a.js("return D.A().acc[arg].name;", x) for x in (j, cp, l)]
    bar = lambda: pg.locator(".wiz .qk-sgb").inner_text() if pg.locator(".wiz .qk-sgb").count() else ""
    items = lambda: [x.split("\n")[0].strip() for x in pg.locator('.wiz [aria-label="Propositions"] .qk-sg').all_inner_texts()]
    tap = lambda t: (pg.locator('.wiz [aria-label="Propositions"] .qk-sg').filter(has=pg.locator("span", has_text=re.compile("^" + re.escape(t)))).first.click(), a.wait(300))
    ta = lambda: pg.input_value(".wiz .qk-tw textarea")
    qk_open(a)
    qk_type(a, "Mar")
    check("Marché" in items(), "« Mar » : %s" % items())
    tap("Marché")
    check(ta() == "Marché ", "texte après « Marché » : %r" % ta())
    check(bar() == "", "barre avant le montant : %r" % bar())
    qk_type(a, "Marché 12 ")
    if bar().startswith("Pour quoi"):
        tap("Courses")
    check(bar().startswith("Payé avec ?"), "après le montant : %r" % bar())
    order = a.js("return D.accList().filter(x => x.type !== 'pret' && !x.hidden).map(x => x.name);")
    check(sorted(items()) == sorted(order) and "€" not in bar(), "« Payé avec ? » : %s (comptes %s)" % (items(), order))
    tap(jn)
    check(ta().rstrip().endswith(jn) and bar().startswith("Quand ?"), "après le compte : %r / %r" % (ta(), bar()))
    tap("Hier")
    check(ta().rstrip().endswith("hier") and bar() == "" and pg.locator(".wiz .qk-tf").count() == 1, "après la date : %r / %r" % (ta(), bar()))
    n0 = a.js("return Object.keys(D.A().tx).length;")
    check(a.js("return Object.keys(D.A().tx).length;") == n0, "enregistré sans le bouton")
    pg.click(".wgo"); a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Marché' && t.amount === -12 && t.date === '2026-11-30');")
    check(t and t["account"] == j, "opération enregistrée : %s" % t)
    # « carte p » : la carte remplace « carte »
    qk_open(a)
    qk_type(a, "Essai 3 carte p")
    check(items() == [cpn], "« carte p » : %s" % items())
    tap(cpn)
    check(ta() == "Essai 3 %s " % cpn, "carte écrite : %r" % ta())
    # après « vers » : les comptes seulement
    qk_type(a, "40 vers Li")
    check(items() == [ln], "« vers Li » : %s" % items())
    # les jours
    qk_type(a, "Essai 3 sa")
    check(items()[:1] == ["Samedi"], "« sa » après le montant : %s" % items())
    # « Autre date… »
    qk_type(a, "Essai 3 %s " % cpn)
    check(bar().startswith("Pour quoi ?"), "catégorie manquante non proposée : %r" % bar())
    tap("Courses")
    check(bar().startswith("Quand ?") and pg.locator('.wiz .qk-tok[data-k="cat"]').inner_text().strip() == "Courses" and pg.locator('.wiz .qk-tok[data-k="name"]').inner_text().strip() == "Essai", "catégorie choisie dans la barre : %r / %s" % (bar(), pg.locator(".wiz .qk-toks").inner_text()))
    tap("Autre date")
    check(pg.locator('.wiz input[aria-label="Autre date"]').count() == 1, "« Autre date… » n'ouvre pas la date")
    a.no_errors("propositions")
    a.close()


@test
def saisie_texte_comprend(br, url):
    """v96 : ce que le texte du + comprend au fil de la frappe (sans « Analyser ») : montant, nom, catégorie (mot ou habitude), compte écrit
    (nom, « cb/carte » + mot), virement (« vers »), revenu (« reçu », « + »), jours (« hier », « samedi », « le 28 » passé), 50/50, plusieurs lignes,
    notification collée, « chaque mois » (échéance à vérifier). Rien n'est enregistré sans le bouton."""
    a = App(br, url, now=dt.datetime(2026, 12, 1, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    c, j, l, cp = a.acc_id("Courant"), a.acc_id("Joint"), a.acc_id("Livret"), a.acc_id("Carte Perso")
    lname, cpname = a.js("return D.A().acc[arg].name;", l), a.js("return D.A().acc[arg].name;", cp)
    def qp(txt, acc=None):
        return a.js("""const ctx = {acc: arg[1], def: D.accList().filter(x => x.type !== 'pret')[0].id, hint: null};
          return D.quickParse(arg[0], ctx).map(o => ({m: o.mode, a: o.amount, n: o.name, c: o.cat && D.A().cat[o.cat].name, acc: o.account, to: o.to, d: o.date, h: o.half, f: o.freq && o.freq.u, sp: o.spans.map(s => s.k + ':' + arg[0].slice(s.s, s.e))}));""", [txt, acc])
    first = a.js("return D.accList().filter(x => x.type !== 'pret')[0].id;")
    r = qp("Boulangerie 4,20 hier")
    check(len(r) == 1 and r[0]["m"] == "expense" and r[0]["a"] == 4.2 and r[0]["n"] == "Boulangerie" and r[0]["d"] == "2026-11-30" and "amt:4,20" in r[0]["sp"] and "date:hier" in r[0]["sp"], "« Boulangerie 4,20 hier » : %s" % r)
    r = qp("50 vers %s" % lname)
    check(r[0]["m"] == "transfer" and r[0]["a"] == 50 and r[0]["to"] == l and r[0]["acc"] == first, "« 50 vers %s » : %s" % (lname, r))
    r = qp("reçu 120 sur le joint")
    check(r[0]["m"] == "income" and r[0]["a"] == 120 and r[0]["acc"] == j, "« reçu 120 sur le joint » : %s" % r)
    r = qp("courses 54 samedi")
    check(r[0]["c"] == "Courses" and r[0]["d"] == "2026-11-28" and r[0]["n"] == "Courses" and "cat:courses" in r[0]["sp"], "« courses 54 samedi » : %s" % r)
    r = qp("Essai 8 %s" % cpname.lower())
    check(r[0]["acc"] == cp and r[0]["n"] == "Essai", "« Essai 8 %s » : %s" % (cpname.lower(), r))
    r = qp("Loyer test 600 le 28")
    check(r[0]["d"] == "2026-11-28", "« le 28 » dans le passé : %s" % r)
    r = qp("+30 remboursement")
    check(r[0]["m"] == "income" and r[0]["a"] == 30, "« +30 remboursement » : %s" % r)
    r = qp("Pain 1,20\nJournal 2,50")
    check([(x["n"], x["a"]) for x in r] == [("Pain", 1.2), ("Journal", 2.5)], "deux lignes : %s" % r)
    r = qp("Paiement de 23,40 EUR chez MONOPRIX avec votre carte")
    check(len(r) == 1 and r[0]["a"] == 23.4 and r[0]["n"] == "Monoprix" and r[0]["m"] == "expense", "notification collée : %s" % r)
    r = qp("Netflix 13,49 chaque mois le 5")
    check(r[0]["f"] == "m" and r[0]["a"] == 13.49 and r[0]["n"] == "Netflix", "« chaque mois » : %s" % r)
    r = qp("Courses 40 en 50/50 sur le joint")
    check(r[0]["h"] and r[0]["acc"] == j, "50/50 : %s" % r)
    # dans le + : 50/50 sur le joint enregistré moitié-moitié ; « chaque mois » prépare une échéance à vérifier
    n0 = a.js("return Object.keys(D.A().tx).length;")
    qk_open(a)
    qk_type(a, "Halles test 40 en 50/50 sur le joint")
    on = pg.locator('.wiz [aria-label="Partage"] .chip.on').all_inner_texts()
    check(on == ["50/50"], "partage 50/50 non compris : %s" % on)
    check(a.js("return Object.keys(D.A().tx).length;") == n0, "enregistré sans le bouton")
    pg.click(".wgo"); a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Halles test');")
    check(t and t["account"] == j and t["amount"] == -40 and t.get("half"), "dépense 50/50 enregistrée : %s" % t)
    qk_open(a)
    qk_type(a, "Netflix 13,49 chaque mois le 5")
    check("Préparer l'échéance" in pg.locator(".wgo").inner_text() and any("Chaque mois" in x for x in pg.locator(".wiz .qk-toks .qk-tok").all_inner_texts()), "« chaque mois » sans échéance : %s" % pg.locator(".wiz").inner_text())
    pg.click(".wgo"); a.wait(600)
    # v99 : la nouvelle échéance pas à pas s'ouvre remplie, à l'étape 4, avec ce qui a été compris
    wz = pg.inner_text(".wz")
    toks = [x.strip() for x in pg.locator(".wz-rc .qk-tok").all_inner_texts()]
    check("Nouvelle échéance" in wz and "Jusqu'à quand ?" in wz and "Netflix" in toks and "−13,49 €" in [x.replace("\u202f", " ").replace("\u00a0", " ") for x in toks] and any("Le 5 du mois, dès déc" in x for x in toks), "échéance pas à pas : %s / %s" % (toks, wz[:300]))
    a.no_errors("texte compris")
    a.close()


@test
def carte_debit_ecart(br, url):
    """v91 (proposition A) : débit de carte validé au montant de la banque, plus petit que prévu : les achats des derniers jours du cycle
    qui font exactement l'écart sont cochés, « Valider et passer 1 achat au 4 janv. » leur donne une date de débit au 1er déc. ; le débit de janvier les reprend."""
    a = App(br, url, now=dt.datetime(2026, 12, 5, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    c = a.acc_id("Carte Perso")
    a.js("""D.Store.bulk([['put', {k: 'tx', id: 'tx_fin1', account: arg, date: '2026-11-30', name: 'Achat fin de mois', amount: -50, splits: [{cat: null, amount: -50}], st: 'saisie', pay: 'cb'}],
      ['put', {k: 'tx', id: 'tx_fin2', account: arg, date: '2026-11-28', name: 'Boulangerie test', amount: -12.4, splits: [{cat: null, amount: -12.4}], st: 'saisie', pay: 'cb'}]]);""", c)
    a.wait(300)
    occ = "return D.occurrences('2027-02-10').filter(o => o.card === arg).map(o => [o.id, o.date, o.amount]);"
    o1 = a.js(occ, c)
    check(o1 and o1[0][1] == "2026-12-04", "débit de décembre absent : %s" % o1)
    dec, jan = -o1[0][2], -o1[1][2]
    a.js("D.SHEET.open({type: 'op', kind: 'tx', occ: D.occurrences('2027-02-10').find(o => o.card === arg)});", c)
    a.wait(500)
    sh = pg.locator(".sheet").last
    check(sh.locator(".cgap").count() == 0, "écart affiché sans changer le montant")
    sh.locator("#op-amt").fill(("%.2f" % (dec - 50)).replace(".", ","))
    a.wait(300)
    gap = sh.locator(".cgap")
    txt = gap.inner_text() if gap.count() else ""
    check("50,00" in txt and "exactement" in txt and "4 janv" in txt, "écart mal expliqué : %r" % txt[:300])
    rows = gap.locator(".cgap-r")
    on = [r.inner_text().split("\n")[0] for r in rows.all() if r.get_attribute("aria-pressed") == "true"]
    check(rows.count() == 2 and on == ["Achat fin de mois"], "achats proposés : %s, cochés %s" % (rows.all_inner_texts(), on))
    btn = sh.locator(".btn.pri", has_text="Valider et passer 1 achat")
    check(btn.count() == 1, "bouton « Valider et passer 1 achat » absent")
    btn.click()
    a.wait(700)
    got = a.js("const t = D.A().tx.tx_fin1, b = D.A().tx.tx_fin2, d = D.A().tx[arg[0]]; return [t.vdate || null, b.vdate || null, d && d.amount];", [o1[0][0]])
    check(got == ["2026-12-01", None, -round(dec - 50, 2)], "après validation : %s" % got)
    o2 = a.js(occ, c)
    check(o2 and o2[0][1] == "2027-01-04" and abs(-o2[0][2] - (jan + 50)) < 0.005, "débit de janvier : %s (attendu %.2f)" % (o2, jan + 50))
    a.no_errors("écart de débit")
    a.close()


@test
def fusion_manuelle(br, url):
    """v93 : fusion faite à la main, rien n'est proposé sans demande. Sur le Joint, le 1er déc. : le virement prévu du Courant, un second virement prévu
    et un versement saisi. Sélection › « Fusionner » : nom proposé, total coché ; la page du compte montre une seule ligne avec ses parts et le solde « puis »
    de la dernière ; le Courant garde ses lignes ; la fiche d'une part propose « Fusionnée dans… » ; « Valider les 3 » valide tout d'un geste
    (les échéances prévues sont créées directement validées) ; le pointage d'un relevé la coche d'un coup ; « Séparer » remet les lignes."""
    a = App(br, url, now=dt.datetime(2026, 11, 28, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    j, c = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("""D.Store.bulk([['put', {k: 'sch', id: 'sch_fz', account: arg[1], name: 'Virement complément', amount: -35.37, splits: [{to: arg[0], amount: -35.37}], freq: {n: 1, u: 'm'}, next: '2026-12-01', anchor: 1, pay: 'virement'}],
      ['put', {k: 'tx', id: 'tx_fz', account: arg[0], date: '2026-12-01', name: 'Versement test', amount: 60, splits: [{cat: null, amount: 60}], st: 'saisie', pay: 'virement'}]]);""", [j, c])
    a.wait(300)
    day = a.js("return D.occurrences('2026-12-01').filter(o => o.date === '2026-12-01' && D.amtFor(o, arg) > 0).map(o => [o.id, o.name, D.amtFor(o, arg)]);", j)
    check(len(day) == 2 and any(x[0] == "tx_s_sch_fz_2026-12-01" for x in day), "échéances du 1er déc. sur le Joint : %s" % day)
    big = [x for x in day if x[0] != "tx_s_sch_fz_2026-12-01"][0]
    total = round(big[2] + 35.37 + 60, 2)
    check(a.js("return Object.keys(D.A().grp).length;") == 0, "un regroupement existe sans demande")
    a.js("D.NAV.push({v: 'acc', id: arg});", j); a.wait(500)
    check(pg.locator(".grpw").count() == 0, "une ligne regroupée apparaît sans demande")
    # liste complète › Sélectionner › les 3 lignes du 1er déc. › Fusionner
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(400)
    pg.click('[aria-label="Sélectionner"]'); a.wait(300)
    dec = pg.locator(".card > div", has=pg.locator(".mhead", has_text="écembre 2026"))
    for n in [big[1], "Virement complément", "Versement test"]:
        dec.locator(".row", has_text=n).first.locator("button.grow").click(); a.wait(150)
    pg.locator(".selbar .btn", has_text="Fusionner").click(); a.wait(500)
    sh = pg.locator(".sheet").last
    check("Fusionner" in sh.inner_text(), "feuille « Fusionner » absente")
    tot = sh.locator(".fz-tot").inner_text()
    check("3 lignes" in tot and ("%.2f" % total).replace(".", ",") in tot.replace("\u202f", "").replace(" ", ""), "total coché : %r (attendu %.2f)" % (tot, total))
    check(sh.locator("#fz-nm").input_value() == "Opérations du 1 déc.", "nom proposé : %r" % sh.locator("#fz-nm").input_value())
    # décocher le versement : deux virements du Courant, le nom suit
    sh.locator(".fz-row", has_text="Versement test").click(); a.wait(200)
    check(sh.locator("#fz-nm").input_value() == "Virements du Courant", "nom proposé pour 2 virements : %r" % sh.locator("#fz-nm").input_value())
    sh.locator(".fz-row", has_text="Versement test").click(); a.wait(200)
    sh.locator("#fz-nm").fill("Arrivées du 1er")
    sh.locator(".btn.pri", has_text="Fusionner en 1 ligne").click(); a.wait(700)
    g = a.js("return Object.values(D.A().grp);")
    check(len(g) == 1 and g[0]["account"] == j and g[0]["name"] == "Arrivées du 1er" and sorted(g[0]["members"]) == sorted([big[0], "tx_s_sch_fz_2026-12-01", "tx_fz"]), "regroupement enregistré : %s" % g)
    # liste du compte : une seule ligne, 3 parts, total, solde « puis » de la dernière part
    row = pg.locator(".grpw")
    check(row.count() == 1, "lignes regroupées sur la page du Joint : %d" % row.count())
    rt = row.first.inner_text().replace("\u202f", "").replace("\u00a0", "").replace(" ", "")
    check("Arrivéesdu1er" in rt and "3parts" in rt and ("%.2f" % total).replace(".", ",") in rt, "ligne regroupée : %r" % rt)
    for n in [big[1], "Virement complément", "Versement test"]:
        check(dec.locator(":scope > .row", has_text=n).count() == 0, "« %s » encore affichée à part" % n)
    run = a.js("const m = D.runBal(arg, '2027-01-31'); return Math.max(...['tx_fz', 'tx_s_sch_fz_2026-12-01', arg2].map(i => m[i]));".replace("arg2", repr(big[0])), j)
    check(("%.2f" % run).replace(".", ",") in rt, "solde « puis » : %r (attendu %.2f)" % (rt, run))
    # le Courant garde ses lignes
    a.js("D.NAV.push({v: 'acc', id: arg});", c); a.wait(500)
    check(pg.locator(".grpw").count() == 0, "regroupement affiché sur le Courant")
    # la fiche d'une part
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx.tx_fz, acc: arg});", j); a.wait(400)
    check(pg.locator(".sheet").last.locator(".btn", has_text="Fusionnée dans « Arrivées du 1er »").count() == 1, "fiche d'une part : « Fusionnée dans… » absent")
    a.js("try { D.SHEET.close(); } catch (e) {}"); a.wait(300)
    # « Valider les 3 »
    a.js("D.NAV.push({v: 'acc', id: arg});", j); a.wait(500)
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(400)
    row = pg.locator(".grpw").first
    row.locator("button.grow").click(); a.wait(300)
    check(row.locator(".grp-in .row").count() == 3, "parts affichées : %d" % row.locator(".grp-in .row").count())
    row.locator(".grp-act .btn", has_text="Valider les 3").click(); a.wait(700)
    if pg.locator(".sheet").count():
        a.js("try { D.SHEET.close(); } catch (e) {}"); a.wait(300)
    st = a.js("return ['tx_fz', 'tx_s_sch_fz_2026-12-01', arg].map(i => { const t = D.A().tx[i]; return t ? [t.st, t.st2 || null] : null; });", big[0])
    check(st[0] == ["pointee", None] and st[1] == ["pointee", "pointee"] and st[2] and st[2][1] == "pointee", "statuts après « Valider les 3 » : %s" % st)
    nxt = a.js("return D.A().sch.sch_fz.next;")
    check(nxt == "2027-01-01", "échéance non avancée : %s" % nxt)
    # pointage d'un relevé : la fusion se coche d'un coup
    a.js("D.SHEET.open({type: 'reconcile', id: arg});", j); a.wait(400)
    sh = pg.locator(".sheet").last
    sh.locator("#rc-d").fill("2026-12-02"); a.wait(300)
    gr = sh.locator(".row", has_text="Arrivées du 1er")
    check(gr.count() == 1 and "3 parts" in gr.inner_text(), "relevé : ligne regroupée absente")
    on0 = gr.locator(".check.on").count()
    gr.click(); a.wait(200)
    check(gr.locator(".check.on").count() != on0, "relevé : la ligne regroupée ne se coche pas")
    a.js("try { D.SHEET.close(); } catch (e) {}"); a.wait(300)
    # Séparer
    a.js("D.SHEET.open({type: 'fuse', gid: Object.keys(D.A().grp)[0], acc: arg, date: '2026-12-01'});", j); a.wait(400)
    pg.locator(".sheet").last.locator(".btn", has_text="Séparer").click(); a.wait(500)
    check(a.js("return Object.keys(D.A().grp).length;") == 0, "« Séparer » n'a pas supprimé le regroupement")
    check(pg.locator(".grpw").count() == 0, "ligne regroupée encore affichée après « Séparer »")
    a.no_errors("fusion manuelle")
    a.close()


@test
def fusion_jours_differents(br, url):
    """v102 : on fusionne aussi des opérations de jours différents, et on choisit le jour de la ligne. Une seule opération cochée dans la liste
    suffit pour ouvrir « Fusionner » : la feuille montre les autres jours (une semaine avant et après) ; le jour proposé est le dernier coché,
    on en choisit un autre ; chaque part garde sa date ; la ligne fusionnée se place au jour choisi avec le solde « puis » de l'ensemble."""
    a = App(br, url, now=dt.datetime(2026, 11, 28, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    j = a.acc_id("Joint")
    a.js("""D.Store.bulk([['put', {k: 'tx', id: 'tx_j1', account: arg, date: '2026-12-01', name: 'Versement un', amount: 60, splits: [{cat: null, amount: 60}], st: 'saisie', pay: 'virement'}],
      ['put', {k: 'tx', id: 'tx_j3', account: arg, date: '2026-12-03', name: 'Versement trois', amount: 40, splits: [{cat: null, amount: 40}], st: 'saisie', pay: 'virement'}]]);""", j)
    a.wait(300)
    a.js("D.NAV.push({v: 'acc', id: arg});", j); a.wait(500)
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(400)
    pg.click('[aria-label="Sélectionner"]'); a.wait(300)
    pg.locator(".card .row", has_text="Versement un").first.locator("button.grow").click(); a.wait(150)
    pg.locator(".selbar .btn", has_text="Fusionner").click(); a.wait(500)
    sh = pg.locator(".sheet").last
    check(sh.locator(".fz-row", has_text="Versement trois").count() == 1, "la feuille ne montre pas les autres jours")
    sh.locator(".fz-row", has_text="Versement trois").click(); a.wait(200)
    check(sh.locator('[aria-label="Jour de la ligne"] .chip.on').inner_text().startswith("3"), "jour proposé : %r" % sh.locator('[aria-label="Jour de la ligne"] .chip.on').inner_text())
    sh.locator(".fz-more", has_text="Plus tôt").click(); a.wait(200)
    sh.locator("#fz-d").fill("2026-12-02"); a.wait(200)
    sh.locator(".btn.pri", has_text="Fusionner en 1 ligne").click(); a.wait(700)
    g = a.js("return Object.values(D.A().grp);")
    check(len(g) == 1 and g[0]["date"] == "2026-12-02" and sorted(g[0]["members"]) == ["tx_j1", "tx_j3"], "fusion enregistrée : %s" % g)
    dates = a.js("return [D.A().tx.tx_j1.date, D.A().tx.tx_j3.date];")
    check(dates == ["2026-12-01", "2026-12-03"], "dates des parts changées : %s" % dates)
    row = pg.locator(".grpw")
    check(row.count() == 1, "lignes fusionnées : %d" % row.count())
    rt = row.first.inner_text().replace("\u202f", "").replace("\u00a0", "").replace(" ", "")
    run = a.js("const m = D.runBal(arg, '2027-01-31'); return Math.max(m.tx_j1, m.tx_j3);", j)
    check("2parts" in rt and "100,00" in rt and ("%.2f" % run).replace(".", ",") in rt, "ligne fusionnée : %r (solde attendu %.2f)" % (rt, run))
    a.no_errors("fusion sur plusieurs jours")
    a.close()


@test
def fusion_deux_cotes(br, url):
    """v94 : une fusion faite seulement de virements entre deux de tes comptes vaut des deux côtés (une seule opération) : sur le Joint
    « Virements du Courant », sur le Courant « Virements vers Joint », même parts ; « Séparer » d'un côté sépare les deux. v95 : une fusion
    v93 (un seul côté) n'est jamais changée par Pécule au démarrage ; elle passe des deux côtés seulement quand on l'enregistre soi-même."""
    a = App(br, url, now=dt.datetime(2026, 11, 28, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    j, c = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("""D.Store.put({k: 'sch', id: 'sch_fz2', account: arg[1], name: 'Virement complément', amount: -35.37, splits: [{to: arg[0], amount: -35.37}], freq: {n: 1, u: 'm'}, next: '2026-12-01', anchor: 1, pay: 'virement'});""", [j, c])
    a.wait(300)
    ids = a.js("return D.occurrences('2026-12-01').filter(o => o.date === '2026-12-01' && D.amtFor(o, arg[0]) > 0 && D.amtFor(o, arg[1]) < 0).map(o => o.id);", [j, c])
    check(len(ids) == 2, "virements du Courant vers le Joint le 1er déc. : %s" % ids)
    a.js("D.SHEET.open({type: 'fuse', acc: arg[0], date: '2026-12-01', ids0: arg[1]});", [j, ids]); a.wait(500)
    sh = pg.locator(".sheet").last
    check("aussi sur Courant" in sh.inner_text(), "la feuille ne dit pas que la fusion vaut aussi sur le Courant")
    sh.locator(".btn.pri", has_text="Fusionner en 1 ligne").click(); a.wait(700)
    g = a.js("return Object.values(D.A().grp);")
    check(len(g) == 1 and g[0]["account"] == j and g[0].get("also") == c and g[0]["name"] == "Virements du Courant" and g[0].get("name2") == "Virements vers Joint", "fusion enregistrée : %s" % g)
    a.js("D.NAV.push({v: 'acc', id: arg});", c); a.wait(500)
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(400)
    row = pg.locator(".grpw", has_text="Virements vers Joint")
    check(row.count() == 1 and "2" in row.first.locator(".grp-n").inner_text(), "ligne fusionnée absente du Courant")
    # fusion v93 (sans « also ») : rien ne change au démarrage ; des deux côtés seulement si on l'enregistre soi-même
    a.js("const g = Object.values(D.A().grp)[0]; D.Store.put({k: 'grp', id: g.id, account: g.account, date: g.date, name: g.name, members: g.members});"); a.wait(300)
    old = a.js("return Object.values(D.A().grp)[0];")
    check(old.get("also") is None, "préparation : fusion v93 non recréée")
    pg.reload(); a.wait(3000)
    g = a.js("return Object.values(D.A().grp);")
    check(g == [old], "fusion v93 changée au démarrage sans demande : %s" % g)
    a.js("D.NAV.push({v: 'acc', id: arg});", c); a.wait(500)
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(400)
    check(pg.locator(".grpw").count() == 0, "fusion v93 affichée sur le Courant sans demande")
    a.js("D.SHEET.open({type: 'fuse', gid: arg[0], acc: arg[1], date: '2026-12-01'});", [old["id"], j]); a.wait(500)
    sh = pg.locator(".sheet").last
    check("aussi sur Courant" in sh.inner_text(), "« Modifier » ne dit pas que la fusion vaudra aussi sur le Courant")
    sh.locator(".btn.pri", has_text="Enregistrer").click(); a.wait(700)
    g = a.js("return Object.values(D.A().grp);")
    check(len(g) == 1 and g[0].get("also") == c and g[0].get("name2") == "Virements vers Joint", "fusion enregistrée par l'utilisateur pas passée des deux côtés : %s" % g)
    # « Séparer » depuis le Courant
    a.js("D.NAV.push({v: 'acc', id: arg});", c); a.wait(500)
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(400)
    row = pg.locator(".grpw", has_text="Virements vers Joint").first
    row.locator("button.grow").click(); a.wait(300)
    row.locator(".grp-act .btn", has_text="Séparer").click(); a.wait(500)
    check(a.js("return Object.keys(D.A().grp).length;") == 0, "« Séparer » depuis le Courant n'a pas séparé les deux côtés")
    a.no_errors("fusion des deux côtés")
    a.close()


@test
def saisie_autre_date(br, url):
    """Bouton + › « Autre date… » dans un autre mois : la date est gardée, même si l'iPhone ne signale pas le changement (champ modifié sans événement) ; pareil pour la 1re date d'une échéance (« chaque mois » ouvre l'échéance avec ce qui est tapé)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    qk_open(a)
    qk_type(a, "37")
    qk_cat(a, "Courses")
    qk_tok(a, "date")
    pg.locator('.wiz [aria-label="Date"] .chip', has_text="Autre date").click(); a.wait(200)
    # comme sur l'iPhone : la valeur change sans événement « input »
    a.js("document.querySelector('[aria-label=\"Autre date\"]').value = '2026-10-05';")
    pg.click('.wgo:has-text("Enregistrer")'); a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(t => t.amount === -37);")
    check(t and t["date"] == "2026-10-05", "date enregistrée : %s" % (t and t["date"]))
    # échéance : 1re date choisie dans un autre mois, sans événement
    qk_open(a)
    qk_type(a, "Abonnement test 9 chaque mois")
    qk_cat(a, "Divers")
    pg.click(".wgo"); a.wait(500)
    toks = [x.strip() for x in pg.locator(".wz-rc .qk-tok").all_inner_texts()]
    check("Abonnement test" in toks and "Divers" in toks, "échéance sans le libellé ou la catégorie tapés dans le + : %s" % toks)
    pg.locator('.wz-rc .qk-tok[data-k="date"]').click(); a.wait(300)
    pg.locator('.wz [aria-label="Quel jour"] .chip', has_text="Autre").click(); a.wait(150)
    pg.fill("#sw-day", "14")
    pg.locator('.wz [aria-label="À partir de"] .chip', has_text="Autre").click(); a.wait(150)
    a.js("document.querySelector('#sw-month').value = '2027-02';")
    pg.locator(".wz .wgo", has_text="Continuer").click(); a.wait(500)
    check("Jusqu'à quand ?" in pg.inner_text(".wz") and "14 févr." in pg.inner_text(".wz-kv"), "mois choisi sans événement : %s" % pg.inner_text(".wz-kv"))
    pg.locator(".wz .wgo", has_text="Créer").click(); a.wait(700)
    sc = a.js("return Object.values(D.A().sch).find(s => s.amount === -9);")
    check(sc and sc["next"] == "2027-02-14" and sc.get("anchor") == 14 and sc["name"] == "Abonnement test", "1re échéance : %s" % (sc and [sc["next"], sc["name"]]))
    check(a.js("return D.A().cat[arg]?.name;", sc["splits"][0].get("cat")) == "Divers", "catégorie de l'échéance")
    a.no_errors("autre date")
    a.close()


@test
def pas_de_zoom_saisie(br, url):
    """iPhone (écran tactile) : tous les champs du bouton + (texte collé, compte, date, libellé) et du formulaire complet sont écrits en 16 px au moins, sinon Safari zoome en les touchant et la page reste agrandie."""
    orig = br.new_context
    br.new_context = lambda **kw: orig(**{**kw, "is_mobile": True, "has_touch": True})
    try:
        a = App(br, url)
    finally:
        br.new_context = orig
    a.import_ic(FICTIF)
    pg = a.pg
    small = lambda sel: a.js("return [...document.querySelectorAll(arg)].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => (e.getAttribute('aria-label') || e.tagName) + ' ' + getComputedStyle(e).fontSize);", sel)
    qk_open(a)
    check(pg.locator('.wiz textarea').count() == 1, "champ de saisie par texte absent")
    check(not small(".wiz input, .wiz textarea, .wiz select"), "champs trop petits à l'ouverture du + : %s" % small(".wiz input, .wiz textarea, .wiz select"))
    qk_type(a, "Essai 12")
    for k in ("amt", "name"):
        qk_tok(a, k)
        check(not small(".wiz input, .wiz textarea, .wiz select"), "champs trop petits (%s) : %s" % (k, small(".wiz input, .wiz textarea, .wiz select")))
    qk_tok(a, "date")
    pg.locator('.wiz [aria-label="Date"] .chip', has_text="Autre date").click(); a.wait(200)
    check(a.js("return document.querySelectorAll('.wiz input[type=date]').length;") == 1, "champ « Autre date » absent")
    check(not small(".wiz input, .wiz textarea, .wiz select"), "champs trop petits (date) : %s" % small(".wiz input, .wiz textarea, .wiz select"))
    a.js("D.SHEET.close()"); a.wait(300)
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    check(not small(".sheet input, .sheet textarea, .sheet select"), "champs trop petits dans le formulaire : %s" % small(".sheet input, .sheet textarea, .sheet select"))
    big = a.js("return parseFloat(getComputedStyle(document.querySelector('#op-amt')).fontSize);")
    check(big >= 40, "montant de la fiche réduit à %s px sur iPhone" % big)
    a.no_errors("zoom")
    a.close()


@test
def fiche_saisie(br, url):
    """Fiche de saisie (maquette A) : montant dans un bloc de couleur, quatre lignes (libellé, catégorie, compte, date), options en interrupteurs ; plus de Tiers, Projet, Surlignage, Moyen de paiement ni Dépense partagée ; « Déjà passée à la banque » valide ; date de débit seulement pour une carte."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet")
    check(sh.locator(".famt").count() == 1 and "Montant" in sh.locator(".famt").inner_text(), "bloc du montant absent")
    rows = sh.locator(".fcard").first.inner_text()
    check(all(x in rows for x in ("Libellé", "Catégorie", "Compte", "Date")), "lignes de la fiche : %r" % rows)
    sh.locator("button", has_text="Plus d'options").first.click(); a.wait(300)
    txt = sh.inner_text()
    gone = [x for x in ("Tiers", "Projet", "Surlignage", "Moyen de paiement", "Dépense partagée", "Remboursement de") if x in txt]
    check(not gone, "champs retirés encore visibles : %s" % gone)
    check("Statut" in txt and "Note" in txt, "Statut ou Note absents de « Plus d'options »")
    check("Date de débit" not in txt, "date de débit proposée hors carte")
    sh.locator("#op-amt").fill("12")
    sh.locator("#op-name").fill("Fiche test")
    sh.locator("#op-cat").click(); a.wait(300)
    sh.locator(".frow-grid .catbtn", has_text="Courses").first.click(); a.wait(200)
    check("Courses" in sh.locator("#op-cat").inner_text(), "catégorie non choisie")
    sh.locator('[role=switch]:has-text("Déjà passée à la banque")').click(); a.wait(200)
    sh.locator(".btn.pri").last.click(); a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Fiche test');")
    check(t and t["st"] == "pointee" and t["amount"] == -12 and a.js("return D.A().cat[arg]?.name;", t["splits"][0]["cat"]) == "Courses" and t["pay"] == "cb", "opération enregistrée : %s" % t)
    # virement : ligne « Vers » ; carte : date de débit dans « Plus d'options »
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Virement").click(); a.wait(200)
    check(sh.locator('label[for="op-to"]').count() == 1, "ligne « Vers » absente pour un virement")
    sh.locator(".famt .seg button", has_text="Dépense").click(); a.wait(200)
    sh.locator("#op-acc").select_option(label="Carte Perso"); a.wait(200)
    sh.locator("button", has_text="Plus d'options").first.click(); a.wait(300)
    check("Date de débit" in sh.inner_text(), "date de débit absente pour une carte")
    a.no_errors("fiche")
    a.close()


@test
def saisie_texte_et_suggestions(br, url):
    """Saisie par texte collé et libellés proposés dès la 1re lettre."""
    a = App(br, url)
    a.import_ic(FICTIF)
    qk_open(a)
    qk_type(a, "Boulangerie 4,20 € hier")
    got = [x.replace("\u00a0", " ").replace("\u202f", " ").strip() for x in a.pg.locator(".wiz .qk-toks .qk-tok").all_inner_texts()]
    check(got[:2] == ["−4,20 €", "Boulangerie"] and got[-1].startswith("Hier"), "texte « Boulangerie 4,20 € hier » mal lu : %s" % got)
    a.pg.click('.wgo:has-text("Enregistrer")')
    a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Boulangerie' && t.amount === -4.2);")
    hier = (dt.date.fromisoformat(a.js("return D.today();")) - dt.timedelta(days=1)).isoformat()
    check(t and t["date"] == hier, "« Boulangerie 4,20 € hier » enregistrée : %s" % (t and t["date"]))
    # montants à une décimale ou sans virgule, libellés gardés en entier
    cases = [("Courses Carrefour 12,5 €", "Courses Carrefour", -12.5), ("Boulangerie 3,5", "Boulangerie", -3.5), ("Ciné 12", "Ciné", -12),
             ("Pain au chocolat 2,40", "Pain au chocolat", -2.4), ("Cadeau de Noël pour Léo 35,90", "Cadeau de Noël pour Léo", -35.9),
             ("Pharmacie de la gare 8,9", "Pharmacie de la gare", -8.9), ("Apéro chez Paul 1 234,5", "Apéro chez Paul", -1234.5),
             ("Remboursement mutuelle 18,7", "Remboursement mutuelle", 18.7), ("Paiement CB 4532 de 18,30 € le 10/11 chez FNAC", "Fnac", -18.3),
             ("Le poinçonneur 12,50 €", "Le poinçonneur", -12.5), ("Le poinçonneur, 12,5 & 3", "Le poinçonneur", -12.5), ("Chez Paul 20 € CB", "Chez Paul", -20)]
    for txt, nm, v in cases:
        r = a.js("return D.parseBankText(arg).map(x => [x.name, x.amount]);", txt)
        check(len(r) == 1 and r[0][0] == nm and near(r[0][1], v), "« %s » lu %s (attendu %s, %s)" % (txt, r, nm, v))
    a.pg.keyboard.press("Escape")
    a.js("try { D.SHEET.close && D.SHEET.close(); } catch (e) {}")
    a.wait(300)
    a.js("D.SHEET.open({type: 'op', kind: 'tx'});")
    a.wait(400)
    a.pg.fill("#op-name", "M")
    a.wait(300)
    check("Marché" in a.pg.inner_text(".sheet"), "« Marché » non proposé après « M »")
    a.pg.fill("#op-name", "lo")
    a.wait(300)
    check("Loyer" in a.pg.inner_text(".sheet"), "« Loyer » (échéancier) non proposé après « lo »")
    a.no_errors("texte")
    a.close()


def h50(a, k):
    """Paire 50/50 du mois k (v76) : [compte, date, nom, montant, statut] du virement, puis de la ligne de la partenaire ; k + "_c1" pour un complément."""
    return a.js("return ['tx_h50_' + arg, 'tx_h50m_' + arg].map(x => { const t = D.A().tx[x]; return t ? [D.A().acc[t.account].name, t.date, t.name, t.amount, t.st] : null; });", k)


def base29(a):
    """Opérations habituelles du 29 nov. importées d'iCompta (jamais touchées par le 50/50 depuis la v75)."""
    return a.js("return Object.values(D.A().tx).filter(t => t.date === '2026-11-29' && !t.h50 && t.st !== 'annulee' && (t.splits || []).every(s => !s.hf)).map(t => [t.name, t.amount]).sort();")


@test
def cinquante_cinquante(br, url):
    """v76 : une paire par mois, à part, ventilée (une part par dépense), au jour du remboursement ; elle suit les dépenses tant qu'elle n'est pas
    validée ; ensuite, une paire « complément » ; les opérations habituelles ne bougent pas."""
    a = App(br, url)
    a.import_ic(FICTIF)
    check(a.js("return D.halfName();") == "Claire", "prénom deviné : %s" % a.js("return D.halfName();"))
    b0 = base29(a)
    check(b0 == [["Claire", 30], ["Virement au Compte joint", -30]], "opérations habituelles du 29 : %s" % b0)
    j = a.acc_id("Joint")
    put = lambda i, d, v: a.js("const [j, i, d, v] = arg; D.Store.put({k: 'tx', id: i, account: j, date: d, name: 'Dépense ' + i.slice(-1), amount: v, splits: [{amount: v, cat: null}], st: 'saisie', half: true});", [j, i, d, v])
    nparts = lambda lid: a.js("return (D.A().tx[arg]?.splits || []).map(s => [s.memo, s.amount]);", lid)
    put("tx_t_a", "2026-11-12", -40)
    a.wait(600)
    check(h50(a, "2026-11") == [["Courant", "2026-11-29", "Virement au Joint (50/50)", -20, "prevue"], ["Joint", "2026-11-29", "Claire (50/50)", 20, "prevue"]], "paire de novembre : %s" % h50(a, "2026-11"))
    put("tx_t_b", "2026-11-20", -10)
    a.wait(600)
    check(nparts("tx_h50_2026-11") == [["Dépense a · 12 nov.", -20], ["Dépense b · 20 nov.", -5]], "une part par dépense : %s" % nparts("tx_h50_2026-11"))
    check([x[3] for x in h50(a, "2026-11")] == [-25, 25], "total : %s" % h50(a, "2026-11"))
    check(base29(a) == b0, "opérations habituelles touchées : %s" % base29(a))
    check(not a.js("return D.occurrences('2027-01-31').filter(o => o.kind === 'half').length;"), "encore des opérations 50/50 calculées")
    a.js("D.Store.put({...D.A().tx.tx_t_a, amount: -60, splits: [{amount: -60, cat: null}]});")
    a.wait(600)
    check([x[3] for x in h50(a, "2026-11")] == [-35, 35], "montant suivi : %s" % h50(a, "2026-11"))
    for i in ["tx_t_a", "tx_t_b"]:
        a.js("D.Store.put({...D.A().tx[arg], half: false});", i)
    a.wait(600)
    check(h50(a, "2026-11") == [None, None], "après décochage : %s" % h50(a, "2026-11"))
    # décembre : paire le 30 déc. ; une fois la ligne de Claire validée, ce qui change part dans un complément
    put("tx_t_c", "2026-12-05", -50)
    a.wait(600)
    check(h50(a, "2026-12") == [["Courant", "2026-12-30", "Virement au Joint (50/50)", -25, "prevue"], ["Joint", "2026-12-30", "Claire (50/50)", 25, "prevue"]], "paire de décembre : %s" % h50(a, "2026-12"))
    a.js("D.Store.put({...D.A().tx['tx_h50m_2026-12'], st: 'pointee'});")
    a.js("D.Store.put({...D.A().tx.tx_t_c, amount: -80, splits: [{amount: -80, cat: null}]});")
    a.wait(600)
    check(h50(a, "2026-12") == [["Courant", "2026-12-30", "Virement au Joint (50/50)", -40, "prevue"], ["Joint", "2026-12-30", "Claire (50/50)", 25, "pointee"]], "ligne validée : %s" % h50(a, "2026-12"))
    check(h50(a, "2026-12_c1") == [None, ["Joint", "2026-12-30", "Claire (50/50) · complément", 15, "prevue"]], "complément : %s" % h50(a, "2026-12_c1"))
    a.js("D.Store.del(D.A().tx.tx_t_c);")
    a.wait(600)
    check(h50(a, "2026-12")[0] is None and h50(a, "2026-12")[1][4] == "pointee", "dépense supprimée : %s" % h50(a, "2026-12"))
    check(h50(a, "2026-12_c1")[1][3] == -25 and "(retirée)" in nparts("tx_h50m_2026-12_c1")[0][0], "complément après suppression : %s" % nparts("tx_h50m_2026-12_c1"))
    a.no_errors("50/50")
    a.close()


@test
def cinquante_cinquante_rentree(br, url):
    """v136 : une rentrée du joint cochée 50/50 vient en moins dans la paire du mois ; si elle dépasse les dépenses, rien n'est créé pour ce mois
    et le reste est reporté sur le mois suivant qui a des opérations 50/50 (« report de novembre ») ; message adapté."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    put = lambda i, d, v: a.js("const [j, i, d, v] = arg; D.Store.put({k: 'tx', id: i, account: j, date: d, name: 'Op ' + i.slice(-1), amount: v, splits: [{amount: v, cat: null}], st: 'saisie', half: true});", [j, i, d, v])
    nparts = lambda lid: a.js("return (D.A().tx[arg]?.splits || []).map(s => [s.memo, s.amount]);", lid)
    put("tx_r_a", "2026-11-12", -40)
    put("tx_r_b", "2026-11-15", 20)
    a.wait(700)
    check([x[3] for x in h50(a, "2026-11")] == [-10, 10], "rentrée en moins : %s" % h50(a, "2026-11"))
    check(nparts("tx_h50m_2026-11") == [["Op a · 12 nov.", 20], ["Op b · 15 nov.", -10]], "parts de Claire : %s" % nparts("tx_h50m_2026-11"))
    h = a.js("const h = D.half50('2026-11'); return [h.half, h.total, h.items.map(x => [x.name, x.half, x.paid, !!x.inc])];")
    check(h == [10, 10, [["Op a", 20, 40, False], ["Op b", -10, 20, True]]], "half50 : %s" % h)
    # fiche de la rentrée : « Partage 50/50 »
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx.tx_r_b});")
    a.wait(500)
    txt = a.pg.inner_text(".sheet")
    check("Partage 50/50" in txt and "vient en moins" in txt, "interrupteur sur la rentrée : %r" % txt[:400])
    a.js("D.SHEET.close();")
    # la rentrée dépasse : pas de paire en novembre, le reste attend (pas de mois suivant)
    a.js("D.Store.put({...D.A().tx.tx_r_b, amount: 100, splits: [{amount: 100, cat: null}]});")
    a.wait(700)
    check(h50(a, "2026-11") == [None, None], "pas de paire quand la rentrée dépasse : %s" % h50(a, "2026-11"))
    p = a.js("const p = D.halfPlan(); return [p.out['2026-11'], p.held && p.held.amount];")
    check(p == [{"to": None, "amount": -30}, -30], "report en attente : %s" % p)
    m = a.js("const h = D.half50('2026-11'); return [h.total, D.half50Msg(h)];")
    check(m[0] == 0 and "Pas de virement de novembre" in m[1] and "30,00" in m[1] and "le mois prochain" in m[1], "message du report : %r" % m)
    # décembre : la dépense absorbe le report
    put("tx_r_c", "2026-12-05", -100)
    a.wait(700)
    check([x[3] for x in h50(a, "2026-12")] == [-20, 20], "décembre avec le report : %s" % h50(a, "2026-12"))
    np = nparts("tx_h50m_2026-12")
    check(sorted(np) == sorted([["Op c · 5 déc.", 50], ["Op a · 12 nov. · report de novembre", 20], ["Op b · 15 nov. · report de novembre", -50]]), "parts de décembre : %s" % np)
    bm = a.js("return D.A().tx['tx_h50m_2026-12'].splits.map(s => s.bm || 0);")
    check(sorted(bm) == [-1, -1, 0], "budgets : mois d'origine (%s)" % bm)
    h = a.js("const h = D.half50('2026-12'); return [h.half, h.total, h.items[0].name, h.items[0].half];")
    check(h == [20, 20, "Report de novembre", -30], "half50 de décembre : %s" % h)
    m = a.js("const h = D.half50('2026-11'); return D.half50Msg(h);")
    check("en décembre" in m, "message de novembre : %r" % m)
    # la rentrée couvre exactement : aucune ligne à 0 €
    a.js("D.Store.put({...D.A().tx.tx_r_b, amount: 40, splits: [{amount: 40, cat: null}]}); D.Store.del(D.A().tx.tx_r_c);")
    a.wait(700)
    check(h50(a, "2026-11") == [None, None] and h50(a, "2026-12") == [None, None], "lignes à 0 € : %s %s" % (h50(a, "2026-11"), h50(a, "2026-12")))
    # saisie rapide : « 50/50 » sur une rentrée du joint
    a.no_errors("50/50 rentrée")
    a.close()


@test
def prorata_ponctuel(br, url):
    """v136 : une opération ponctuelle du joint cochée « Au prorata » compte une fois, dans le virement au prorata qui suit sa date ;
    une rentrée qui dépasse les charges du mois est reportée sur le mois suivant."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j, cour = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("""const [j, cour] = arg; D.Store.put({...D.S(), k: 'set', id: 'set_main', prorata: {from: cour, name: 'Claire', day: 1, since: '2026-11', incomes: [{from: '2026-11', me: 3000, partner: 2000}]}});
      D.Store.put({k: 'sch', id: 'sch_t_ch', account: j, name: 'Charges', amount: -300, splits: [{amount: -300, cat: null}], freq: {n: 1, u: 'm'}, next: '2026-12-10', anchor: 10, start: '2026-12-10', prorata: true});""", [j, cour])
    a.wait(600)
    check(a.js("return [D.prTxMonth('2026-12-01'), D.prTxMonth('2026-12-02'), D.prTxMonth('2026-11-15')];") == ["2026-12", "2027-01", "2026-12"], "mois du virement qui suit")
    # par la fiche : une dépense ponctuelle du joint
    a.js("D.SHEET.open({type: 'op', kind: 'tx', acc: arg});", j)
    a.wait(500)
    a.pg.fill("#op-amt", "100")
    a.pg.fill("#op-name", "Plombier")
    a.pg.fill("#op-date", "2026-11-15")
    sw = a.pg.locator('.sheet [role=switch]:has-text("Au prorata des salaires")')
    check(sw.count() == 1, "pas de case prorata sur une opération ponctuelle du joint")
    sw.click()
    a.wait(200)
    check("Une fois" in a.pg.inner_text(".sheet") and "de décembre" in a.pg.inner_text(".sheet"), "texte de la case : %r" % a.pg.inner_text(".sheet")[:600])
    a.pg.locator('.sheet button:has-text("Enregistrer")').last.click()
    a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Plombier');")
    check(t and t.get("prorata") is True, "case prorata non enregistrée : %s" % t)
    m = a.js("const m = D.prMonth('2026-12'); return [m.N, m.mine, m.hers, m.items.map(x => [x.kind, x.name, x.v])];")
    check(m[:3] == [400, 240, 160] and ["tx", "Plombier", 100] in m[3], "décembre avec la dépense : %s" % m)
    check(a.js("return D.prMonth('2026-11').N;") == 0, "la dépense compte aussi en novembre")
    # une rentrée ponctuelle qui dépasse : report sur janvier
    a.js("D.Store.put({k: 'tx', id: 'tx_t_rem', account: arg, date: '2026-11-20', name: 'Remboursement assurance', amount: 600, splits: [{amount: 600, cat: null}], st: 'saisie', prorata: true});", j)
    a.wait(600)
    m = a.js("const m = D.prMonth('2026-12'); return [m.N, m.mine, m.hers, m.carry];")
    check(m == [-200, 0, 0, -200], "décembre en excédent : %s" % m)
    m = a.js("const m = D.prMonth('2027-01'); return [m.N, m.mine, m.hers, m.carry, m.items.filter(x => x.kind === 'rep').map(x => [x.name, x.v])];")
    check(m == [100, 60, 40, 0, [["Report de décembre", -200]]], "janvier avec le report : %s" % m)
    her = a.js("const s = D.A().sch[D.PR_IDS.her]; return [s.next, s.amount, s.ov?.['2027-01-01']?.amount ?? null];")
    check(her[0] == "2026-12-01" and her[1] == 0 and her[2] == 40, "ligne de Claire : %s" % her)
    # écran du partage
    a.js("D.NAV.push({v: 'joint'});")
    a.wait(500)
    a.pg.locator('button[aria-label="Mois suivant"]').click()
    a.wait(300)
    txt = a.pg.inner_text("main")
    check("Remboursement assurance" in txt and "reportés sur janvier" in txt and "une fois" in txt, "écran du partage : %r" % txt[:800])
    a.no_errors("prorata ponctuel")
    a.close()


@test
def cinquante_cinquante_passage_v76(br, url):
    """v76 : les lignes par dépense de la v75 non validées sont regroupées dans la paire du mois ; une ligne déjà validée reste et compte comme remboursée."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j, co = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("""const [j, co] = arg; D.Store.bulk([
      ['put', {k: 'tx', id: 'tx_h50_tx_m1', account: co, date: '2026-11-29', name: 'Virement au Joint (50/50)', amount: -20, splits: [{to: j, amount: -20, hf: 'tx_m1', hi: 0}], st: 'prevue', h50: 'tx_m1'}],
      ['put', {k: 'tx', id: 'tx_h50m_tx_m1', account: j, date: '2026-11-29', name: 'Claire (50/50)', amount: 20, splits: [{amount: 20, hf: 'tx_m1', hi: 0}], st: 'pointee', h50: 'tx_m1'}],
      ['put', {k: 'tx', id: 'tx_m1', account: j, date: '2026-11-12', name: 'Cinéma', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', half: true}]]);""", [j, co])
    a.wait(900)
    got = a.js("return Object.values(D.A().tx).filter(t => t.h50).map(t => [t.id, t.amount, t.st, t.h50k || null]).sort();")
    check(got == [["tx_h50_2026-11", -20, "prevue", "2026-11"], ["tx_h50m_tx_m1", 20, "pointee", "2026-11"]], "après le passage : %s" % got)
    a.no_errors("passage v76")
    a.close()


@test
def cinquante_cinquante_parts_ajoutees(br, url):
    """v77 : une part ajoutée à la main dans une opération de la paire 50/50 reste quand les dépenses changent ; seules les moitiés sont recalculées."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    a.js("D.Store.put({k: 'tx', id: 'tx_pa', account: arg, date: '2026-11-12', name: 'Cinéma', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', half: true});", j)
    a.wait(600)
    a.js("""const [j] = arg; for (const [id, v] of [['tx_h50_2026-11', -54], ['tx_h50m_2026-11', 54]]) { const t = D.A().tx[id], own = v < 0 ? {to: j, amount: v, cat: null} : {amount: v, cat: null};
      const splits = [own, ...t.splits]; D.Store.put({...t, splits, amount: Math.round(splits.reduce((a, x) => a + x.amount, 0) * 100) / 100}); }""", [j])
    a.wait(600)
    check([x[3] for x in h50(a, "2026-11")] == [-74, 74], "parts ajoutées gardées : %s" % h50(a, "2026-11"))
    h = a.js("const h = D.half50('2026-11'); return [h.half, h.fixed, h.total, D.half50Msg(h)];")
    check(h[:3] == [20, 54, 74], "message : montants %s" % h[:3])
    check(h[3].startswith("💕 My love,\nVirement de novembre : 74,00") and "dont 50/50 : 20,00" in h[3] and h[3].endswith("Merci !"), "message : %r" % h[3])
    a.js("D.Store.put({...D.A().tx.tx_pa, amount: -60, splits: [{amount: -60, cat: null}]});")
    a.wait(600)
    check([x[3] for x in h50(a, "2026-11")] == [-84, 84], "après changement de la dépense : %s" % h50(a, "2026-11"))
    a.js("D.Store.put({...D.A().tx.tx_pa, half: false});")
    a.wait(600)
    check([x[3] for x in h50(a, "2026-11")] == [-54, 54], "dépense décochée, parts ajoutées seules : %s" % h50(a, "2026-11"))
    a.no_errors("parts ajoutées")
    a.close()


@test
def cinquante_cinquante_etat_des_deux_cotes(br, url):
    """v78 : le virement de la paire est « prévu » côté compte qui rembourse et côté joint ; une ancienne paire sans état côté joint est corrigée ; un état choisi à la main reste."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    a.js("D.Store.put({k: 'tx', id: 'tx_pe', account: arg, date: '2026-11-12', name: 'Cinéma', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', half: true});", j)
    a.wait(600)
    st = lambda: a.js("const t = D.A().tx['tx_h50_2026-11'], m = D.A().tx['tx_h50m_2026-11']; return [t.st, t.st2 || null, m.st];")
    check(st() == ["prevue", "prevue", "prevue"], "à la création : %s" % st())
    a.js("const t = {...D.A().tx['tx_h50_2026-11']}; delete t.st2; D.Store.put(t);")
    a.wait(600)
    check(st() == ["prevue", "prevue", "prevue"], "ancienne paire sans état côté joint : %s" % st())
    a.js("D.Store.put({...D.A().tx['tx_h50_2026-11'], st2: 'saisie'});")
    a.wait(600)
    check(st() == ["prevue", "saisie", "prevue"], "état choisi à la main : %s" % st())
    a.no_errors("état des deux côtés")
    a.close()


@test
def cinquante_cinquante_depuis_le_courant(br, url):
    """50/50 : un livret qui vire parfois vers le joint en fin de mois n'est jamais pris pour le compte d'où part ta moitié."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j, liv, cour = a.acc_id("Joint"), a.acc_id("Livret"), a.acc_id("Courant")
    for d in ["2026-08-30", "2026-09-29", "2026-10-30"]:
        a.js("""const [j, l, d] = arg; D.Store.put({k: 'tx', id: 'tx_liv_' + d, account: l, date: d, name: 'Virement au Joint', amount: -100, splits: [{to: j, amount: -100}], st: 'pointee', st2: 'pointee'});""", [j, liv, d])
    a.wait(500)
    check(a.js("return D.halfFrom();") == cour, "ta moitié partirait du compte %s" % a.js("return D.A().acc[D.halfFrom()]?.name;"))
    a.js("""D.Store.put({k: 'tx', id: 'tx_test_half2', account: arg, date: '2026-11-12', name: 'Cinéma test', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', half: true});""", j)
    a.wait(500)
    l = h50(a, "2026-11")
    check(l[0] and l[0][0] == "Courant" and l[0][3] == -20, "ta moitié ne part pas du Courant : %s" % l)
    on_liv = a.js("return Object.values(D.A().tx).filter(t => t.h50 && t.account === arg).length;", liv)
    check(not on_liv, "ligne 50/50 sur le livret")
    a.no_errors("50/50 depuis le courant")
    a.close()


@test
def cinquante_cinquante_sans_compte_joint(br, url):
    """Compte joint indiqué explicitement, jamais deviné par son nom : sans compte joint (cas d'une autre utilisatrice), rien du 50/50 ; on l'active dans la fiche du compte."""
    a = App(br, url)
    a.import_ic(FICTIF, joint=[])
    j = a.acc_id("Joint")
    check(a.js("return D.halfJoint();") is None, "un compte est pris pour le joint d'après son nom")
    a.js("D.SHEET.open({type: 'op', kind: 'tx', acc: arg});", j)
    a.wait(500)
    check("Remboursement 50/50" not in a.pg.inner_text(".sheet"), "option 50/50 proposée sans compte joint")
    a.js("D.SHEET.close();")
    a.wait(300)
    a.pg.evaluate("location.hash = '#accueil'")
    a.wait(300)
    check("50/50" not in a.pg.inner_text("main"), "question 50/50 sur l'accueil sans compte joint")
    check(not [k for k in a.js("return D.dataChecks().map(c => c.key);") if k.startswith("half")], "vérification 50/50 sans compte joint")
    # fiche du compte : interrupteur « Compte joint »
    a.js("D.SHEET.open({type: 'acc', id: arg});", j)
    a.wait(500)
    a.pg.locator('.sheet [role=switch]:has-text("Compte joint")').click()
    a.wait(200)
    a.pg.locator('.sheet button.link:has-text("Enregistrer"), .sheet button:has-text("Enregistrer")').first.click()
    a.wait(500)
    check(a.js("return D.halfJoint();") == j, "le compte marqué joint n'est pas reconnu")
    a.js("D.SHEET.open({type: 'op', kind: 'tx', acc: arg});", j)
    a.wait(500)
    check("Remboursement 50/50" in a.pg.inner_text(".sheet"), "option 50/50 absente après avoir marqué le compte joint")
    a.js("D.SHEET.close();")
    a.wait(300)
    a.no_errors("sans compte joint")
    a.close()


@test
def compte_joint_import_et_mise_a_jour(br, url):
    """Import iCompta : la réponse à « compte joint ? » est enregistrée ; mise à jour : le compte où des dépenses 50/50 sont déjà cochées est marqué joint."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    check(a.js("return Object.values(D.A().acc).filter(x => x.joint).map(x => x.name);") == ["Joint"], "réponse à l'import mal enregistrée : %s" % a.js("return Object.values(D.A().acc).filter(x => x.joint).map(x => x.name);"))
    # données d'avant la mise à jour : aucun compte marqué, une dépense 50/50 sur la carte du joint
    cj = a.acc_id("Carte Joint")
    a.js("""const [j, cj] = arg; D.Store.bulk([['put', {...D.A().acc[j], joint: false}], ['put', {...D.S(), jointMig: false}],
      ['put', {k: 'tx', id: 'tx_mig_half', account: cj, date: '2026-11-12', name: 'Restaurant', amount: -60, splits: [{amount: -60, cat: null}], st: 'saisie', half: true}]]);""", [j, cj])
    a.wait(800)
    check(a.js("return [D.A().acc[arg].joint, D.S().jointMig, D.halfJoint()];", j) == [True, True, j], "migration : %s" % a.js("return [D.A().acc[arg].joint, D.S().jointMig, D.halfJoint()];", j))
    a.no_errors("compte joint")
    a.close()


@test
def ventilation_avec_virement(br, url):
    """Ventilation : « + Ajouter un virement » ajoute une part vers un autre compte (dépense et revenu, signe ±), soldes des deux comptes justes, compte conservé à la réouverture."""
    a = App(br, url)
    a.import_ic(FICTIF)
    cour, liv, j = a.acc_id("Courant"), a.acc_id("Livret"), a.acc_id("Joint")
    b0 = a.js("return [D.balance(arg[0]), D.balance(arg[1])];", [cour, liv])
    def fill(acc, mode, total, name, parts):
        a.js("D.SHEET.open({type: 'op', kind: 'tx', acc: arg});", acc)
        a.wait(500)
        sh = a.pg.locator(".sheet")
        sh.locator('[role=tab]:has-text("%s"), button:has-text("%s")' % (mode, mode)).first.click()
        sh.locator("#op-amt").fill(total)
        sh.locator("#op-name").fill(name)
        sh.locator('button:has-text("Plusieurs catégories")').click()
        a.wait(300)
        # parts : [(montant, négatif?, compte de virement ou None)] ; la 2e ligne vide de départ est retirée à la fin
        for k, (v, neg, to) in enumerate(parts):
            row = 0 if k == 0 else k + 1
            if k > 0:
                sh.locator('button:has-text("%s")' % ("+ Ajouter un virement" if to else "+ Ajouter une part")).click()
                a.wait(200)
            sh.locator('[aria-label="Montant de la part"]').nth(row).fill(v)
            if neg:
                sh.locator('[aria-label="Inverser le signe de la part"]').nth(row).click()
            if to:
                sh.locator('[aria-label="Virement vers"]').last.select_option(to)
        sh.locator('[aria-label="Retirer la part"]').nth(1).click()
        a.wait(200)
        a.pg.screenshot(path=os.path.join(OUT, "ventilation-virement-%s.png" % mode))
        check("Équilibrée" in sh.inner_text(), "%s : ventilation pas équilibrée" % name)
        sh.locator('button:has-text("Enregistrer")').last.click()
        a.wait(600)
        return a.js("return Object.values(D.A().tx).find(x => x.name === arg);", name)
    t = fill(cour, "Dépense", "50", "Courses et épargne", [("30", False, None), ("20", False, liv)])
    check(t and t["amount"] == -50 and sorted([sp["amount"], sp.get("to")] for sp in t["splits"]) == sorted([[-30, None], [-20, liv]]), "dépense : %s" % (t and t["splits"]))
    b1 = a.js("return [D.balance(arg[0]), D.balance(arg[1])];", [cour, liv])
    check(near(b1[0], b0[0] - 50) and near(b1[1], b0[1] + 20), "soldes après la dépense : %s (avant %s)" % (b1, b0))
    t2 = fill(j, "Revenu", "100", "Claire ventilée", [("120", False, None), ("20", True, liv)])
    check(t2 and t2["amount"] == 100 and sorted([sp["amount"], sp.get("to")] for sp in t2["splits"]) == sorted([[120, None], [-20, liv]]), "revenu : %s" % (t2 and t2["splits"]))
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]});", t["id"])
    a.wait(500)
    check(a.pg.locator('.sheet [aria-label="Virement vers"]').input_value() == liv, "compte du virement perdu à la réouverture")
    a.js("D.SHEET.close();")
    a.no_errors("ventilation avec virement")
    a.close()


@test
def compte_joint_prorata(br, url):
    """Prorata des salaires : seuls les éléments cochés (échéances du joint et de ses cartes, enveloppes du joint, rentrées) comptent ; deux lignes par mois (ton virement, la ligne de l'autre) ; annuelle lissée ; ligne validée figée."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j, cour, cj = a.acc_id("Joint"), a.acc_id("Courant"), a.acc_id("Carte Joint")
    # réglage par l'écran
    a.js("D.NAV.push({v: 'joint'});")
    a.wait(400)
    a.pg.click('main button:has-text("Configurer")')
    a.wait(400)
    sh = a.pg.locator(".sheet")
    sh.locator("#pr-f").select_option(cour)
    sh.locator("#pr-n").fill("Claire")
    sh.locator("#pr-m").fill("3000")
    sh.locator("#pr-p").fill("2000")
    check("60 %" in sh.inner_text(), "prorata 60/40 non affiché")
    sh.locator('button:has-text("Enregistrer")').last.click()
    a.wait(500)
    check(a.js("return D.prOn();") is True, "réglage du prorata non enregistré")
    # cocher le loyer (échéance du joint) par sa fiche
    loyer = a.js("return Object.values(D.A().sch).find(s => s.name === 'Loyer').id;")
    a.js("D.SHEET.open({type: 'op', kind: 'sch', src: D.A().sch[arg]});", loyer)
    a.wait(500)
    a.pg.locator('.sheet [role=switch]:has-text("Au prorata des salaires")').click()
    a.wait(200)
    a.pg.locator('.sheet button:has-text("Enregistrer")').last.click()
    a.wait(500)
    check(a.js("return !!D.A().sch[arg].prorata;", loyer), "case « Au prorata » de l'échéance non enregistrée")
    # cocher le budget Courses du joint : « Plus d'options » de ses réglages (v142) ; puis décocher et le cocher par sa ligne (données d'avant la v142)
    lid = a.js("return Object.values(D.A().bud).find(l => D.A().cat[l.cat]?.name === 'Courses').id;")
    a.js("D.NAV.push({v: 'bdgOpt', id: D.A().bud[arg].budget});", lid)
    a.wait(500)
    sw = a.pg.locator('main [role=switch]:has-text("Au prorata des salaires")')
    sw.click()
    a.wait(400)
    check(a.js("return !!D.A().bdg[D.A().bud[arg].budget].prorata;", lid), "case « Au prorata » du budget non enregistrée")
    sw.click()
    a.wait(400)
    a.js("D.Store.put({...D.A().bud[arg], prorata: true});", lid)
    a.wait(300)
    check(sw.get_attribute("aria-checked") == "true", "une enveloppe déjà au prorata doit rester cochée")
    a.js("D.NAV.pop();")
    a.wait(300)
    # pas de case pour une échéance hors joint ; une annuelle sur la carte du joint (lissée) et une rentrée du joint
    epargne = a.js("return Object.values(D.A().sch).find(s => s.name === 'Épargne').id;")
    a.js("D.SHEET.open({type: 'op', kind: 'sch', src: D.A().sch[arg]});", epargne)
    a.wait(400)
    check("Au prorata" not in a.pg.inner_text(".sheet"), "case prorata proposée hors compte joint")
    a.js("D.SHEET.close();")
    a.js("""const [j, cj] = arg; D.Store.bulk([
      ['put', {k: 'sch', id: 'sch_t_assur', account: cj, name: 'Assurance carte', amount: -120, splits: [{amount: -120, cat: null}], freq: {n: 1, u: 'y'}, next: '2027-03-10', anchor: 10, prorata: true}],
      ['put', {k: 'sch', id: 'sch_t_caf', account: j, name: 'CAF', amount: 100, splits: [{amount: 100, cat: null}], freq: {n: 1, u: 'm'}, next: '2026-12-08', anchor: 8, prorata: true}]]);""", [j, cj])
    a.wait(500)
    # un virement vers le joint peut aussi être coché : vu du joint, il réduit le total
    vj = a.js("return Object.values(D.A().sch).find(s => s.name === 'Virement au Joint').id;")
    a.js("D.SHEET.open({type: 'op', kind: 'sch', src: D.A().sch[arg]});", vj)
    a.wait(500)
    check("Au prorata des salaires" in a.pg.inner_text(".sheet"), "pas de case prorata sur un virement vers le joint")
    a.js("D.SHEET.close();")
    a.js("D.Store.put({...D.A().sch[arg], prorata: true});", vj)
    a.wait(300)
    check(near(a.js("return D.prMonth('2026-12').N;"), 1200 + 600 + 10 - 100 - 2000), "virement coché mal compté : %s" % a.js("return D.prMonth('2026-12').N;"))
    a.js("D.Store.put({...D.A().sch[arg], prorata: false});", vj)
    a.wait(300)
    m = a.js("return D.prMonth('2026-12');")
    check(near(m["N"], 1200 + 600 + 10 - 100), "total à partager en décembre : %s (attendu 1710)" % m["N"])
    check(near(m["mine"], 1026) and near(m["hers"], 684), "parts : %s / %s (attendu 1026 / 684)" % (m["mine"], m["hers"]))
    a.wait(400)
    check(sorted(a.js("return Object.values(D.A().sch).filter(s => s.prAuto).map(s => s.name);")) == ["Claire (prorata)", "Virement au Joint (prorata)"], "les deux échéances du prorata ne sont pas créées")
    occ = a.js("return D.occurrences('2026-12-31').filter(o => /^sch_pr_/.test(o.sch || '') && o.date.startsWith('2026-12')).map(o => [o.account, o.name, o.amount, o.date, (o.splits[0] || {}).to || null]);")
    check(sorted(occ) == sorted([[cour, "Virement au Joint (prorata)", -1026, "2026-12-01", j], [j, "Claire (prorata)", 684, "2026-12-01", None]]), "lignes de décembre : %s" % occ)
    # ligne validée : elle ne bouge plus
    a.js("""const o = D.occurrences('2026-12-31').find(x => x.sch === 'sch_pr_her' && x.date === '2026-12-01'); const {virtual, odate, ...t} = o; D.Store.put({...t, k: 'tx', st: 'saisie'});""")
    vid = a.js("return D.occurrences('2027-01-31').length >= 0 && Object.keys(D.A().tx).find(id => id.startsWith('tx_s_sch_pr_her_2026-12'));")
    a.js("D.Store.put({...D.A().sch.sch_t_caf, prorata: false});")
    a.wait(500)
    check(vid and a.js("return D.A().tx[arg].amount;", vid) == 684, "ligne validée modifiée")
    check(not a.js("return D.occurrences('2026-12-31').some(o => o.sch === 'sch_pr_her' && o.date.startsWith('2026-12'));"), "ligne validée encore prévue")
    check(near(a.js("return D.occurrences('2027-01-31').find(o => o.sch === 'sch_pr_her' && o.date.startsWith('2027-01')).amount;"), 724), "janvier ne suit pas le nouveau total")
    check(near(a.js("return D.prMonth('2026-12').N;"), 1810), "décocher la CAF ne change pas le total")
    # budget entier au prorata (réglage du budget) : la ligne Courses compte même décochée
    bid = a.js("return D.A().bud[arg].budget;", lid)
    a.js("D.Store.put({...D.A().bud[arg], prorata: false});", lid)
    a.js("D.NAV.push({v: 'bdgOpt', id: arg});", bid)
    a.wait(500)
    a.pg.locator('main [role=switch]:has-text("Au prorata des salaires")').click()
    a.wait(500)
    check(a.js("return !!D.A().bdg[arg].prorata;", bid), "case « Au prorata » du budget non enregistrée")
    check(any(x["name"].startswith("Courses") for x in a.js("return D.prMonth('2027-01').items;")), "budget au prorata non compté")
    # échéancier du joint : la ligne de l'autre personne apparaît avec son montant
    a.pg.evaluate("location.hash = '#echeancier'")
    a.wait(400)
    a.pg.locator('main [aria-label^="Changer de compte"]').click()
    a.wait(300)
    a.pg.click('.sheet .row:has-text("Joint") >> nth=0')
    a.wait(400)
    ech = a.pg.inner_text("main")
    check("Claire (prorata)" in ech, "ligne du prorata absente de l'échéancier du joint : %s" % ech.replace("\n", " | ")[-400:])
    check("Échéance Prêt" in ech, "mensualité du prêt absente de l'échéancier du joint")
    a.pg.screenshot(path=os.path.join(OUT, "echeancier-joint.png"), full_page=True)
    # prêt payé par le joint : case dans sa fiche, mensualité comptée
    n0 = a.js("return D.prMonth('2027-01').N;")
    a.pg.click('main .row:has-text("Échéance Prêt")')
    a.wait(500)
    a.pg.locator('.sheet [role=switch]:has-text("Au prorata des salaires")').click()
    a.wait(200)
    a.pg.locator('.sheet button:has-text("Enregistrer")').last.click()
    a.wait(500)
    check(a.js("return !!D.A().acc[arg].loan.prorata;", a.acc_id("Prêt")), "case prorata du prêt non enregistrée")
    check(near(a.js("return D.prMonth('2027-01').N;"), n0 + 500), "mensualité du prêt non comptée : %s (avant %s)" % (a.js("return D.prMonth('2027-01').N;"), n0))
    a.js("D.NAV.push({v: 'joint'});")
    a.wait(400)
    check("à partager" in a.pg.inner_text("main"), "écran du prorata vide")
    a.pg.screenshot(path=os.path.join(OUT, "prorata.png"), full_page=True)
    a.no_errors("prorata")
    a.close()


@test
def tri_et_filtres_retenus(br, url):
    """Comptes : tri « Date, récentes d'abord » par défaut ; le tri et les filtres choisis sont retenus (même après réouverture de l'app) ; « Tout effacer » revient au défaut."""
    a = App(br, url)
    a.import_ic(FICTIF)
    cour = a.acc_id("Courant")
    a.js("D.NAV.push({v: 'acc', id: arg});", cour)
    a.wait(500)
    a.pg.click('[aria-label="Rechercher dans les opérations"]')
    a.wait(300)
    a.pg.click('[aria-label="Filtres et tri"]')
    a.wait(400)
    check(a.pg.locator("#fl-s").input_value() == "dd", "tri par défaut : %s" % a.pg.locator("#fl-s").input_value())
    a.pg.locator("#fl-s").select_option("da")
    a.pg.locator('.sheet button:has-text("Appliquer")').last.click()
    a.wait(400)
    check(a.js("return D.S().accSort;") == "da", "tri non retenu")
    a.pg.reload()
    a.wait(1500)
    a.js("D.NAV.push({v: 'acc', id: arg});", cour)
    a.wait(500)
    a.pg.click('[aria-label="Rechercher dans les opérations"]')
    a.wait(300)
    a.pg.click('[aria-label="Filtres et tri"]')
    a.wait(400)
    check(a.pg.locator("#fl-s").input_value() == "da", "tri perdu après réouverture")
    a.pg.locator('.sheet button:has-text("Tout effacer")').click()
    a.wait(400)
    check(a.js("return D.S().accSort;") == "dd", "« Tout effacer » ne revient pas au tri par défaut")
    a.no_errors("tri retenu")
    a.close()


@test
def verifications_donnees(br, url):
    """Vérifications : question 50/50 posée une fois sur l'accueil, incohérences repérées (50/50 sur un livret, carte sans compte, compte supprimé, ventilation fausse, livret négatif, budget périmé) et nettoyage."""
    a = App(br, url)
    a.import_ic(FICTIF)
    check(a.js("return D.dataChecks().map(c => c.key);") == [], "fichier propre signalé : %s" % a.js("return D.dataChecks().map(c => c.title);"))
    j, liv, cour = a.acc_id("Joint"), a.acc_id("Livret"), a.acc_id("Courant")
    # 1. 50/50 utilisé : Pécule demande confirmation une fois
    a.js("""D.Store.put({k: 'tx', id: 'tx_v_half', account: arg, date: '2026-11-12', name: 'Cinéma', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', half: true});""", j)
    a.wait(500)
    a.pg.evaluate("location.hash = '#accueil'")
    a.wait(400)
    main = a.pg.inner_text("main")
    check("Remboursement 50/50" in main and "Courant" in main, "question 50/50 absente de l'accueil")
    a.pg.screenshot(path=os.path.join(OUT, "accueil-50-50.png"))
    a.pg.click('main button:has-text("Oui")')
    a.wait(400)
    check(a.js("return [D.S().halfOk, D.S().halfFrom] ;") == [True, cour], "confirmation 50/50 non enregistrée : %s" % a.js("return [D.S().halfOk, D.S().halfFrom];"))
    check("Remboursement 50/50" not in a.pg.inner_text("main"), "la question 50/50 reste affichée")
    # 2. moitié réglée sur un livret : signalé sur l'accueil et dans la fiche
    a.js("D.Store.put({...D.S(), halfFrom: arg});", liv)
    a.wait(400)
    check("half-from" in a.js("return D.dataChecks().map(c => c.key);"), "50/50 depuis un livret non signalé")
    check("part du Livret" in a.pg.inner_text("main"), "alerte 50/50 absente de l'accueil")
    a.js("D.SHEET.open({type: 'half'});")
    a.wait(400)
    check("n'est pas un compte courant" in a.pg.inner_text(".sheet"), "pas d'avertissement dans la fiche 50/50")
    a.js("D.SHEET.close();")
    a.wait(300)
    a.js("D.Store.put({...D.S(), halfFrom: arg});", cour)
    # 3. autres incohérences
    bud = a.js("return Object.values(D.A().bdg).find(b => /Loisirs/.test(b.name)).id;")
    a.js("""const [j, l, bud] = arg; D.Store.bulk([
      ['put', {k: 'acc', id: 'acc_v_card', name: 'Carte orpheline', type: 'carte', linked: 'acc_nope', debitDay: 4, initial: 0, hidden: false, order: 50}],
      ['put', {k: 'tx', id: 'tx_v_lost', account: j, date: '2026-11-05', name: 'Vers un compte disparu', amount: -10, splits: [{to: 'acc_nope', amount: -10}], st: 'saisie'}],
      ['put', {k: 'tx', id: 'tx_v_sum', account: j, date: '2026-11-06', name: 'Ventilation fausse', amount: -30, splits: [{amount: -20, cat: null}], st: 'saisie'}],
      ['put', {k: 'tx', id: 'tx_v_neg', account: l, date: '2026-11-07', name: 'Retrait énorme', amount: -999999, splits: [{amount: -999999, cat: null}], st: 'pointee'}],
      ['put', {k: 'tx', id: 'tx_v_bdg', account: j, date: '2026-11-08', name: 'Rattachement périmé', amount: -12, splits: [{amount: -12, cat: null, bdg: bud}], st: 'saisie'}]]);""", [j, liv, bud])
    a.wait(600)
    keys = a.js("return D.dataChecks().map(c => c.key);")
    for k in ["card-acc_v_card", "lost", "split-sum", "neg-" + liv, "bdg-stale"]:
        check(k in keys, "incohérence non repérée : %s (repérées : %s)" % (k, keys))
    check("incohérences" in a.pg.inner_text("main"), "pas d'alerte d'incohérences sur l'accueil")
    a.pg.evaluate("location.hash = '#reglages'")
    a.js("D.NAV.push({v: 'health'});")
    a.wait(500)
    a.pg.screenshot(path=os.path.join(OUT, "verifications.png"), full_page=True)
    a.pg.click('.card:has-text("budget qui ne suit pas") button:has-text("Nettoyer")')
    a.wait(500)
    check("bdg-stale" not in a.js("return D.dataChecks().map(c => c.key);"), "« Nettoyer » n'a pas retiré le rattachement")
    check(a.js("return D.A().tx.tx_v_bdg.splits[0].bdg;") is None, "rattachement toujours présent")
    a.no_errors("vérifications")
    a.close()


@test
def import_echeances_semaines_et_montant(br, url):
    """Import iCompta : échéance toutes les 4 semaines (unité 1 = semaine) et montant porté par l'échéance (« useSumOfSplits » à 0), cas réel."""
    path = os.path.join(OUT, "echeances.cdb")
    if os.path.exists(path):
        os.remove(path)
    f, names = fixture_icompta.build_echeances(path)
    a = App(br, url)
    a.import_ic(path)
    sch = a.js("return Object.fromEntries(Object.values(D.A().sch).map(s => [s.name, [s.amount, s.freq.n + s.freq.u, s.next]]));")
    check(sch.get("Salle de sport") == [-29.99, "4w", "2026-12-11"], "salle de sport : %s" % sch.get("Salle de sport"))
    check(sch.get("Argent de poche") == [220, "1m", "2026-12-01"], "argent de poche : %s" % sch.get("Argent de poche"))
    dates = ["2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28"]
    want, got = fixture_icompta.truth(f, names, dates)["Courant"], a.projected(dates)["Courant"]
    for d, x, y in zip(dates, got, want):
        check(near(x, y), "Courant au %s : Pécule %s, iCompta %s" % (d, x, y))
    a.no_errors("échéances semaines")
    a.close()


@test
def ventilation_part_negative(br, url):
    """Ventilation : une part peut être négative (bouton ±), l'équilibre se fait sur la somme signée, et le signe est conservé à la réouverture."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    a.js("D.SHEET.open({type: 'op', kind: 'tx', acc: arg, mode: 'income'});", j)
    a.wait(500)
    sh = a.pg.locator(".sheet")
    sh.locator('button:has-text("Revenu"), [role=tab]:has-text("Revenu")').first.click() if sh.locator('button:has-text("Revenu"), [role=tab]:has-text("Revenu")').count() else None
    a.wait(200)
    sh.locator("#op-amt").fill("100")
    sh.locator("#op-name").fill("Claire test")
    sh.locator('button:has-text("Plusieurs catégories")').click()
    a.wait(300)
    parts = sh.locator('[aria-label="Montant de la part"]')
    parts.nth(0).fill("120")
    parts.nth(1).fill("20")
    sh.locator('[aria-label="Inverser le signe de la part"]').nth(1).click()
    a.wait(200)
    sh.locator('[aria-label="Montant de la part"]').nth(1).scroll_into_view_if_needed()
    a.pg.screenshot(path=os.path.join(OUT, "ventilation.png"))
    check("Équilibrée" in sh.inner_text(), "ventilation 120 / −20 pas équilibrée : %s" % sh.inner_text()[-200:])
    sh.locator('button:has-text("Enregistrer")').last.click()
    a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(x => x.name === 'Claire test');")
    check(t and t["amount"] == 100 and sorted(sp["amount"] for sp in t["splits"]) == [-20, 120], "opération enregistrée : %s" % (t and [t["amount"], [sp["amount"] for sp in t["splits"]]]))
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]});", t["id"])
    a.wait(500)
    vals = a.pg.locator('.sheet [aria-label="Montant de la part"]').evaluate_all("els => els.map(e => e.value)")
    check(sorted(vals) == ["-20", "120"], "signe perdu à la réouverture : %s" % vals)
    a.js("D.SHEET.close();")
    a.no_errors("part négative")
    a.close()


@test
def valider_supprimer_annuler(br, url):
    """Valider une opération, la supprimer, annuler la suppression."""
    a = App(br, url)
    a.import_ic(FICTIF)
    c = a.acc_id("Courant")
    v0 = a.js("return D.balance(arg, {cleared: true});", c)
    t = a.js("return Object.values(D.A().tx).find(t => t.account === arg && t.st === 'saisie' && t.name === 'Frais bancaires');", c)
    check(t, "opération « Frais bancaires » à valider introuvable")
    a.pick("Courant")
    a.js("D.NAV.push({v: 'acc', id: arg});", c); a.wait(500)  # v124 : les opérations sont sur la page du compte
    a.pg.locator("main .row:has-text('Frais bancaires') [aria-label^='Statut']").first.click()
    a.wait(500)
    v1 = a.js("return D.balance(arg, {cleared: true});", c)
    check(near(v1, v0 - 6.5), "validation : solde validé %s → %s (attendu −6,50)" % (v0, v1))
    b0 = a.js("return D.balance(arg);", c)
    a.js("D.Store.del(D.A().tx[arg]);", t["id"])
    a.wait(800)
    check(near(a.js("return D.balance(arg);", c), b0 + 6.5), "suppression sans effet sur le solde")
    a.js("D.Hist.close(); return D.Hist.undo(D.Hist.list[0]);")
    a.wait(800)
    check(a.js("return !!D.A().tx[arg];", t["id"]), "annulation : opération non restaurée")
    a.no_errors("valider")
    a.close()


@test
def sauvegarde_aller_retour(br, url):
    """Télécharger la sauvegarde, repartir de zéro, la restaurer : données identiques."""
    a = App(br, url)
    a.import_ic(FICTIF)
    a.js("D.NAV.push({v: 'data'});")
    a.wait(500)
    with a.pg.expect_download() as dl:
        a.pg.click("text=Télécharger une sauvegarde complète (JSON)")
    path = os.path.join(OUT, "sauvegarde-test.json")
    dl.value.save_as(path)
    snap = "const U = ['lastExport', 'bakSnooze', 'theme', 'guideDone', 'prevSpan', 'glanceSpan']; return D.Store.all().filter(o => o.k !== 'bak').map(o => { o = {...o}; if (o.k === 'set') U.forEach(k => delete o[k]); return JSON.stringify(o); }).sort();"
    before = a.js(snap)
    proj = a.projected(DATES)
    a.close()
    b = App(br, url)
    with b.pg.expect_file_chooser() as fc:
        b.pg.get_by_text("Restaurer une sauvegarde").first.click()
    fc.value.set_files(path)
    b.wait(600)
    if b.pg.locator('.sheet button:has-text("Restaurer")').count():
        b.pg.locator('.sheet button:has-text("Restaurer")').last.click()
    b.wait(3500)
    after = b.js(snap)
    missing = set(before) - set(after)
    check(not missing, "%d éléments perdus à la restauration : %s" % (len(missing), sorted(missing)[:2]))
    check(b.projected(DATES) == proj, "soldes projetés différents après restauration")
    b.no_errors("restauration")
    b.close()


@test
def saisie_echeance(br, url):
    """Bouton + › type « Échéance » (v137) : la nouvelle échéance pas à pas (v99) ; dépense de 15 €, catégorie Divers,
    le 12 de chaque mois à partir de novembre, jusqu'au 12 janv. 2027 (fin refusée si avant la première fois)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    n0 = a.js("return Object.keys(D.A().sch).length;")
    qk_open(a, "Échéance")
    pg.locator(".wz .wz-wide", has_text="Dépense").click(); a.wait(300)
    pg.fill("#sw-amt", "15")
    pg.locator('.wz [aria-label="Catégorie"] button', has_text="Toutes").click(); a.wait(300)
    pg.locator(".wz .fpgrid .catbtn", has_text="Divers").first.click(); a.wait(300)
    wz = pg.inner_text(".wz")
    check("Nouvelle échéance" in wz and "C'est quoi ?" in wz and "Divers" in pg.locator('.wz [aria-label="Catégorie"] .chip.on').inner_text(), "échéance sans la saisie du + : %s" % wz[:300])
    pg.locator(".wz .wgo", has_text="Continuer").click(); a.wait(400)
    pg.locator('.wz [aria-label="Quel jour"] .chip', has_text="Autre").click(); a.wait(150)
    pg.fill("#sw-day", "12"); a.wait(150)
    check("1re fois le 12 nov." in pg.inner_text(".wz"), "1re fois : %s" % pg.inner_text(".wz")[-300:])
    pg.locator(".wz .wgo", has_text="Continuer").click(); a.wait(400)
    pg.locator('.wz [aria-label="Jusqu\'à quand"] .chip', has_text="Jusqu'au").click(); a.wait(200)
    pg.fill("#sw-end", "2026-10-01")
    pg.locator(".wz .wgo", has_text="Créer").click(); a.wait(400)
    check("avant la première fois" in pg.inner_text(".wz") and a.js("return Object.keys(D.A().sch).length;") == n0, "fin avant le début acceptée")
    pg.fill("#sw-end", "2027-01-12")
    pg.locator(".wz .wgo", has_text="Créer").click(); a.wait(700)
    s = a.js("return Object.values(D.A().sch).find(s => s.amount === -15);")
    check(a.js("return Object.keys(D.A().sch).length;") == n0 + 1 and s, "échéance non créée")
    check(s["next"] == "2026-11-12" and s["name"] == "Divers", "prochaine date : %s (attendu 2026-11-12), nom %s" % (s["next"], s["name"]))
    check(a.js("return D.A().cat[arg]?.name;", s["splits"][0].get("cat")) == "Divers", "catégorie de l'échéance")
    occ = a.js("return D.occurrences('2027-01-31').filter(o => o.name === arg).map(o => o.date);", s["name"])
    check(occ[:3] == ["2026-11-12", "2026-12-12", "2027-01-12"], "occurrences : %s" % occ)
    occ = a.js("return D.occurrences('2027-12-31').filter(o => o.name === arg).map(o => o.date);", s["name"])
    check(occ == ["2026-11-12", "2026-12-12", "2027-01-12"] and s.get("end") == "2027-01-12" and s.get("start") == "2026-11-12", "fin non respectée : %s (fin %s)" % (occ, s.get("end")))
    a.no_errors("échéance")
    a.close()


@test
def restauration_exacte(br, url):
    """Réglages › Sauvegarde › Restaurer : retour exact à l'état sauvegardé (ce qui a été saisi depuis disparaît)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    snap = "const U = ['lastExport', 'bakSnooze', 'theme', 'guideDone', 'prevSpan', 'glanceSpan']; return D.Store.all().filter(o => o.k !== 'bak').map(o => { o = {...o}; if (o.k === 'set') U.forEach(k => delete o[k]); return JSON.stringify(o); }).sort();"
    a.js("D.NAV.push({v: 'data'});")
    a.wait(500)
    with a.pg.expect_download() as dl:
        a.pg.click("text=Télécharger une sauvegarde complète (JSON)")
    path = os.path.join(OUT, "sauvegarde-exacte.json")
    dl.value.save_as(path)
    before = a.js(snap)
    a.js("D.Store.put({k: 'tx', id: 'tx_apres', account: D.accList()[0].id, date: '2026-11-11', name: 'Saisie après la sauvegarde', amount: -5, splits: [{amount: -5}], st: 'saisie'});")
    a.js("const s = {...Object.values(D.A().sch)[0]}; s.amount = -1; s.splits = [{...s.splits[0], amount: -1}]; D.Store.put(s);")
    a.wait(300)
    a.pg.set_input_files("#dv-r", path)
    a.wait(500)
    a.pg.locator('.sheet button:has-text("Restaurer")').last.click()
    a.wait(3500)
    after = a.js(snap)
    check(not a.js("return !!D.A().tx.tx_apres;"), "l'opération saisie après la sauvegarde est toujours là")
    cp = a.pg.evaluate("() => [JSON.parse(localStorage.getItem('pecule-copie-op-info') || 'null'), (localStorage.getItem('pecule-copie-op') || '').includes('tx_apres')]")
    check(cp[0] and cp[0]["why"] == "restauration" and cp[1], "copie d'avant la restauration : %s" % cp)
    check(set(before) == set(after), "%d différence(s) après restauration" % len(set(before) ^ set(after)))
    a.no_errors("restauration")
    a.close()


@test
def securite_enregistrement_echoue(br, url):
    """v79 : si l'enregistrement sur l'appareil échoue, un bandeau le dit tout de suite (et disparaît quand ça remarche) ; place pleine : les copies de sécurité sont retirées avant tes données."""
    a = App(br, url)
    a.import_ic(FICTIF)
    a.pg.evaluate("""() => { const o = Storage.prototype.setItem; window.__failSave = true;
      Storage.prototype.setItem = function (k, v) { if (k === 'pecule-local' && window.__failSave) { const e = new Error('plein'); e.name = 'QuotaExceededError'; throw e; } return o.call(this, k, v); }; }""")
    a.js("D.Store.put({k: 'tx', id: 'tx_se1', account: D.accList()[0].id, date: '2026-11-11', name: 'Essai', amount: -5, splits: [{amount: -5}], st: 'saisie'});")
    a.wait(500)
    bar = a.pg.locator(".saveerr")
    check(bar.count() == 1 and "n'arrive plus à enregistrer" in bar.inner_text(), "bandeau absent")
    check(bar.locator("button:has-text('Télécharger')").count() == 1, "bouton Télécharger absent")
    a.pg.evaluate("() => { window.__failSave = false; }")
    a.js("D.Store.put({...D.A().tx.tx_se1, name: 'Essai 2'});")
    a.wait(500)
    check(a.pg.locator(".saveerr").count() == 0, "bandeau toujours là alors que l'enregistrement remarche")
    check("Essai 2" in a.pg.evaluate("() => localStorage.getItem('pecule-local')"), "pas enregistré après retour")
    a.pg.evaluate("""() => { localStorage.setItem('pecule-copie-op', '[]'); localStorage.setItem('pecule-copie-op-info', JSON.stringify({why: 'restauration', at: '2026-11-11T10:00', count: 0}));
      const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pecule-local' && localStorage.getItem('pecule-copie-op') !== null) { const e = new Error('plein'); e.name = 'QuotaExceededError'; throw e; } return o.call(this, k, v); }; }""")
    a.js("D.Store.put({...D.A().tx.tx_se1, name: 'Essai 3'});")
    a.wait(500)
    check(a.pg.locator(".saveerr").count() == 0, "place pleine : bandeau alors que les copies pouvaient être retirées")
    st = a.pg.evaluate("() => [localStorage.getItem('pecule-local').includes('Essai 3'), localStorage.getItem('pecule-copie-op')]")
    check(st == [True, None], "place pleine : %s" % st)
    a.errors[:] = [e for e in a.errors if "enregistrement impossible" not in e]
    a.no_errors("enregistrement échoué")
    a.close()


@test
def securite_donnees_illisibles(br, url):
    """v79 : des données illisibles au démarrage ne sont jamais remplacées ; écran « Récupérer » (copie à télécharger, restauration d'une sauvegarde)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    good = a.pg.evaluate("() => localStorage.getItem('pecule-local')")
    docs = [d for d in json.loads(good) if d.get("k") != "bak"]
    path = os.path.join(OUT, "securite-sauvegarde.json")
    json.dump({"app": "pecule", "version": 1, "date": "2026-11-11", "docs": docs}, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    bad = good[: len(good) // 2]
    a.pg.evaluate("(v) => localStorage.setItem('pecule-local', v)", bad)
    a.pg.reload()
    a.wait(2500)
    check("Impossible de lire tes données" in a.body(), "écran de récupération absent")
    check(a.pg.locator('button:has-text("Réessayer")').count() == 1, "bouton Réessayer absent")
    a.wait(1500)
    st = a.pg.evaluate("() => [localStorage.getItem('pecule-local'), localStorage.getItem('pecule-secours')]")
    check(st[0] == bad, "les données illisibles ont été remplacées")
    check(st[1] == bad, "copie de secours absente")
    with a.pg.expect_download() as dl:
        a.pg.click("text=Télécharger la copie de mes données")
    out = os.path.join(OUT, "securite-illisible.json")
    dl.value.save_as(out)
    check(open(out, encoding="utf-8").read() == bad, "copie téléchargée différente")
    a.pg.set_input_files("#rc-r", path)
    a.wait(600)
    check("Remplacer par la sauvegarde du" in a.body(), "confirmation absente")
    a.pg.click('button:has-text("Remplacer")')
    a.wait(3000)
    check("Impossible de lire" not in a.body(), "toujours sur l'écran de récupération")
    n = a.js("return Object.keys(D.A().tx).length;")
    check(n == len([d for d in docs if d["k"] == "tx"]), "opérations après restauration : %s" % n)
    check(a.pg.evaluate("() => localStorage.getItem('pecule-secours')") == bad, "copie de secours perdue")
    a.errors[:] = [e for e in a.errors if "données illisibles" not in e]
    a.no_errors("données illisibles")
    a.close()


@test
def securite_copies(br, url):
    """v79 : copie avant chaque nouvelle version ; Réglages › Sauvegarde › Copies de sécurité : revenir à cet état (réversible)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    n0 = a.js("return D.Store.all().length;")
    a.pg.evaluate("() => localStorage.setItem('pecule-run', '78')")
    a.pg.reload()
    a.wait(2500)
    info = a.pg.evaluate("() => JSON.parse(localStorage.getItem('pecule-copie-maj-info') || 'null')")
    check(info and info["why"] == "maj" and info["from"] == 78 and info["count"] == n0 and info["at"].startswith("2026-11-11"), "copie avant la mise à jour : %s" % info)
    check(a.pg.evaluate("() => localStorage.getItem('pecule-run')") == str(info["to"]), "version notée")
    a.js("D.NAV.push({v: 'data'});")
    a.wait(500)
    row = a.pg.locator("[data-copy=maj]")
    check(row.count() == 1 and ("Avant la mise à jour 78\u00a0→\u00a0%d" % info["to"]) in row.inner_text(), "ligne de la copie : %s" % (row.inner_text() if row.count() else None))
    a.js("D.Store.put({k: 'tx', id: 'tx_cp1', account: D.accList()[0].id, date: '2026-11-11', name: 'Après la copie', amount: -7, splits: [{amount: -7}], st: 'saisie'});")
    a.wait(400)
    row.locator("button:has-text('Revenir')").click()
    a.wait(400)
    a.pg.locator('.sheet button:has-text("Revenir")').last.click()
    a.wait(2500)
    check(not a.js("return !!D.A().tx.tx_cp1;"), "l'opération saisie après la copie est toujours là")
    op = a.pg.evaluate("() => JSON.parse(localStorage.getItem('pecule-copie-op-info') || 'null')")
    check(op and op["why"] == "retour", "copie d'avant le retour : %s" % op)
    a.pg.locator("[data-copy=op] button:has-text('Revenir')").click()
    a.wait(400)
    a.pg.locator('.sheet button:has-text("Revenir")').last.click()
    a.wait(2500)
    check(a.js("return !!D.A().tx.tx_cp1;"), "retour annulé : l'opération n'est pas revenue")
    a.no_errors("copies de sécurité")
    a.close()


@test
def previsions_et_themes(br, url):
    """Prévisions 12, 24, 36 mois sur chaque compte ; thèmes clair, sombre, automatique."""
    a = App(br, url)
    a.import_ic(FICTIF)
    a.pg.evaluate("location.hash = '#prev'")
    a.wait(500)
    for acc in ["Courant", "Joint", "Livret", "Carte Perso", "Prêt"]:
        a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', mainAcc: Object.values(D.A().acc).find(x => x.name === arg).id});", acc)
        for n in ("12 mois", "24 mois", "36 mois"):
            if a.pg.locator('main button:text-is("%s")' % n).count():
                a.pg.locator('main button:text-is("%s")' % n).first.click()
                a.wait(300)
            a.no_errors("prévisions %s %s" % (acc, n))
    for th in ("dark", "light", "auto"):
        a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', theme: arg});", th)
        a.wait(250)
        a.no_errors("thème %s" % th)
    a.close()


@test
def valider_virement(br, url):
    """Valider un virement entre tes comptes d'un seul geste : les deux côtés le sont ; idem pour revenir en « créée »."""
    a = App(br, url)
    a.import_ic(FICTIF)
    c, j = a.acc_id("Courant"), a.acc_id("Joint")
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Virement au Compte joint' && t.date === '2026-11-29');")
    check(t and t.get("st") == "saisie" and t.get("st2") == "saisie", "virement de test : %s" % t)
    vc, vj = a.js("return D.balance(arg, {cleared: true, upTo: '2026-11-30'});", c), a.js("return D.balance(arg, {cleared: true, upTo: '2026-11-30'});", j)
    a.pick("Joint")
    a.js("D.NAV.push({v: 'acc', id: D.mainAcc()});"); a.wait(500)  # v124 : les opérations sont sur la page du compte
    a.pg.locator("main .row").filter(has_text="Virement").filter(has_text="29").first.locator("[aria-label^='Statut']").click()
    a.wait(500)
    t2 = a.js("return D.A().tx[arg];", t["id"])
    check(t2["st"] == "pointee" and t2["st2"] == "pointee", "validé depuis le Joint : statuts %s / %s" % (t2["st"], t2["st2"]))
    check(near(a.js("return D.balance(arg, {cleared: true, upTo: '2026-11-30'});", c), vc - 30) and near(a.js("return D.balance(arg, {cleared: true, upTo: '2026-11-30'});", j), vj + 30), "soldes validés des deux comptes")
    a.pg.locator("main .row").filter(has_text="Virement").filter(has_text="29").first.locator("[aria-label^='Statut']").click() if a.pg.locator("main .row").filter(has_text="Virement").filter(has_text="29").count() else a.js("D.Store.put({...D.A().tx[arg], st: 'saisie', st2: 'saisie'});", t["id"])
    a.wait(500)
    a.no_errors("virement")
    a.close()


@test
def reorganiser_comptes(br, url):
    """Comptes › Réorganiser : les cartes se rangent sous leur compte ; ↑ échange avec la voisine affichée ; l'accueil suit."""
    a = App(br, url)
    a.import_ic(FICTIF)
    def cards_home():
        return a.js("return D.kidsOf(D.accList(), arg).map(c => c.name);", a.acc_id("Joint"))  # v140 : plus de cartes sur l'accueil
    before = cards_home()
    check(len(before) == 2, "cartes sous le Joint : %s" % before)
    a.pg.evaluate("location.hash = '#mes'")
    a.wait(400)
    a.pg.click("text=Réorganiser")
    a.wait(300)
    rows = a.pg.locator("main .card .row .t1").all_inner_texts()
    check(rows.index(before[1]) == rows.index(before[0]) + 1 and rows.index(before[0]) == rows.index("Joint") + 1, "cartes non rangées sous le Joint : %s" % rows)
    check(a.pg.locator('[aria-label="Monter %s"]' % before[0]).is_disabled(), "la première carte peut encore monter")
    a.pg.click('[aria-label="Monter %s"]' % before[1])
    a.wait(500)
    a.pg.click('[aria-label="Terminer la réorganisation"]')
    after = cards_home()
    check(after == before[::-1], "ordre des cartes : %s (attendu %s)" % (after, before[::-1]))
    a.pg.evaluate("location.hash = '#mes'")
    a.wait(300)
    a.pg.click("text=Réorganiser")
    a.wait(300)
    a.pg.click('[aria-label="Monter Joint"]')
    a.wait(500)
    rows = a.pg.locator("main .card .row .t1").all_inner_texts()
    check(rows[:4] == ["Joint", after[0], after[1], "Courant"], "Joint monté avec ses cartes : %s" % rows[:5])
    a.pick("Livret")
    small = a.pg.locator("main .hsm .hs-n").all_inner_texts()
    check(small[:2] == ["Joint", "Courant"], "petits cercles pas dans l'ordre des comptes : %s" % small)
    a.no_errors("réorganiser")
    a.close()


@test
def menus_comptes_dans_l_ordre(br, url):
    """Les menus déroulants de comptes suivent l'ordre de l'écran Comptes (chaque compte suivi de ses cartes), même si l'ordre enregistré est désordonné."""
    a = App(br, url)
    a.import_ic(FICTIF)
    # ordre enregistré volontairement désordonné : les cartes en fin de liste, mélangées
    a.js("""const L = Object.values(D.A().acc); const pos = n => ({'Courant': 0, 'Joint': 1, 'Livret': 2, 'Prêt': 3, 'Carte Claire': 4, 'Carte Perso': 5, 'Carte Joint': 6})[n] ?? 9;
            D.Store.bulk(L.map(x => ['put', {...x, order: pos(x.name)}]));""")
    a.wait(400)
    def screen_order():
        a.pg.evaluate("location.hash = '#mes'")
        a.wait(400)
        a.pg.click("text=Réorganiser")
        a.wait(300)
        rows = a.pg.locator("main .card .row .t1").all_inner_texts()
        a.pg.click('[aria-label="Terminer la réorganisation"]')
        a.wait(200)
        return rows
    def menu_order():
        a.js("D.SHEET.open({type: 'op'});")
        a.wait(500)
        opts = a.pg.evaluate("() => [...document.querySelectorAll('#op-acc option')].map(o => o.text.trim())")
        a.js("D.SHEET.close();")
        a.wait(300)
        return opts
    rows, opts = screen_order(), menu_order()
    check(len(opts) >= 5, "menu des comptes introuvable : %s" % opts)
    check([o for o in opts if o in rows] == [r for r in rows if r in opts], "menu %s ≠ écran Comptes %s" % (opts, rows))
    j = opts.index("Joint")
    check(opts[j + 1].startswith("Carte") and opts[j + 2].startswith("Carte"), "cartes du Joint pas sous le Joint : %s" % opts)
    # on inverse les deux cartes du Joint : le menu suit
    first, second = opts[j + 1], opts[j + 2]
    a.pg.evaluate("location.hash = '#mes'")
    a.wait(400)
    a.pg.click("text=Réorganiser")
    a.wait(300)
    a.pg.click('[aria-label="Monter %s"]' % second)
    a.wait(500)
    a.pg.click('[aria-label="Terminer la réorganisation"]')
    a.wait(200)
    opts2 = menu_order()
    j2 = opts2.index("Joint")
    check(opts2[j2 + 1:j2 + 3] == [second, first], "menu après inversion : %s" % opts2)
    # même ordre dans le menu de l'assistant +
    a.pg.evaluate("location.hash = '#accueil'")
    a.wait(300)
    texts = a.pg.evaluate("() => [...document.querySelectorAll('select')].map(s => [...s.options].map(o => o.text.trim()))")
    for t in texts:
        if second in t and first in t:
            check(t.index(second) < t.index(first), "un menu garde l'ancien ordre : %s" % t)
    a.no_errors("menus de comptes")
    a.close()


@test
def echeancier_choix_du_compte(br, url):
    """Échéancier : même menu « Choisir un compte » que l'accueil (cartes sous leur compte) ; le choix ne change pas le compte de l'accueil."""
    a = App(br, url)
    a.import_ic(FICTIF)
    a.pick("Courant")
    main0 = a.js("return D.S().mainAcc;")
    a.pg.evaluate("location.hash = '#echeancier'")
    a.wait(500)
    pill = a.pg.locator('main [aria-label^="Changer de compte"]')
    check(pill.count() == 1, "pas de menu de compte dans l'échéancier")
    check(not a.pg.locator('main [role=tablist][aria-label="Compte"]').count(), "les anciennes pastilles de comptes sont encore là")
    pill.click()
    a.wait(400)
    sheet = a.pg.inner_text(".sheet")
    check("Choisir un compte" in sheet and "Carte Joint" in sheet and "Carte Claire" in sheet, "feuille de choix incomplète : %s" % sheet.replace("\n", " | ")[:300])
    a.pg.click('.sheet .row:has-text("Joint") >> nth=0')
    a.wait(500)
    check("Joint" in a.pg.locator('main [aria-label^="Changer de compte"]').inner_text(), "le menu n'affiche pas le compte choisi")
    body = a.pg.inner_text("main")
    check("Virement au Joint" in body or "Virement" in body, "échéances du Joint absentes : %s" % body.replace("\n", " | ")[:300])
    check(a.js("return D.S().mainAcc;") == main0, "choisir dans l'échéancier a changé le compte de l'accueil")
    a.pg.screenshot(path=os.path.join(OUT, "echeancier.png"))
    # une carte peut être choisie aussi
    a.pg.locator('main [aria-label^="Changer de compte"]').click()
    a.wait(400)
    a.pg.click('.sheet .nest .row:has-text("Carte Joint")')
    a.wait(500)
    check("Carte Joint" in a.pg.locator('main [aria-label^="Changer de compte"]').inner_text(), "carte non choisie dans l'échéancier")
    a.no_errors("échéancier, choix du compte")
    a.close()


@test
def rentrees_et_solde_de_depart(br, url):
    """Accueil sans « Prochaine rentrée » (maquette F). Changer le signe du solde de départ : avertissement avant d'enregistrer."""
    a = App(br, url)
    a.import_ic(FICTIF)
    c = a.acc_id("Courant")
    a.js("D.Store.put({k: 'tx', id: 'tx_prime', account: arg, date: '2026-11-28', name: 'Prime', amount: 300, splits: [{amount: 300}], st: 'saisie'});", c)
    a.pick("Courant")
    t = a.pg.inner_text("main section")
    check("rentrée" not in t.lower() and "Tu peux encore dépenser" in t, "accueil : %s" % t.replace("\n", " | ")[:300])
    a.js("D.SHEET.open({type: 'acc', id: arg});", c)
    a.wait(500)
    check(not a.pg.locator(".sheet .banner[role=status]").count(), "avertissement affiché sans changement")
    a.pg.click('.sheet [aria-label="Changer le signe"]')
    a.wait(300)
    w = a.pg.inner_text(".sheet .banner[role=status]") if a.pg.locator(".sheet .banner[role=status]").count() else ""
    check("passera de" in w and "Seul le signe change" in w, "pas d'avertissement en changeant le signe : %s" % w)
    a.no_errors("solde de départ")
    a.close()


@test
def icones_categories(br, url):
    """Icônes des catégories (maquette N) : choisies d'après le nom, modifiables, affichées partout en pictogrammes."""
    a = App(br, url)
    a.import_ic(FICTIF)
    got = a.js("return Object.fromEntries(D.cats().map(c => [c.name, D.catIc(c.id)]));")
    want = {"Salaire": "euro", "Loyer": "home", "Courses": "cart", "Loisirs": "ticket", "Cinéma": "ticket", "Assurance": "shield", "Divers": "dots", "Cantine": "utensils"}
    for k, v in want.items():
        check(got.get(k) == v, "icône de « %s » : %s (attendu %s)" % (k, got.get(k), v))
    for name, k in (("Prêt immobilier (Intérêt)", "trend"), ("Prêt immobilier (Assurance)", "shield"), ("Léo - Périscolaire", "child"), ("Natation Léo", "swim"),
                    ("Restaurants / Cafés", "coffee"), ("Hugo - Études", "grad"), ("Énergie", "bolt"), ("Cash / Retrait", "cash"), ("CAF", "people"), ("Appel de fonds", "building"),
                    ("Frais bancaires", "bank"), ("Noël", "tree"), ("Anniversaires", "cake"), ("Abonnement", "screen"), ("Transports", "train"), ("Scolarité ", "backpack"), ("Hovelacque", None)):
        g = a.js("return D.guessIc(arg);", name)
        check(g == k, "nom « %s » : %s (attendu %s)" % (name, g, k))
    # « Pour quoi ? » du + montre des pictogrammes
    qk_open(a)
    qk_type(a, "5")
    qk_tok(a, "cat")
    check(a.pg.locator('.wiz [aria-label="Catégories"] .cic svg').count() >= 5, "pas de pictogrammes dans « Pour quoi ? » du +")
    a.pg.keyboard.press("Escape")
    a.js("try { D.SHEET.close(); } catch (e) {}")
    # changer l'icône d'une catégorie
    cid = a.js("return D.cats().find(c => c.name === 'Divers').id;")
    a.js("D.SHEET.open({type: 'cat', id: arg});", cid)
    a.wait(400)
    a.pg.click('.sheet .icpick[aria-label="Cadeaux"]')
    a.pg.locator('.sheet button:has-text("Enregistrer")').first.click()
    a.wait(400)
    check(a.js("return D.catIc(arg);", cid) == "gift", "icône choisie non enregistrée")
    a.js("D.NAV.push({v: 'cats'});")
    a.wait(400)
    check(a.pg.locator("main .cic svg").count() >= 8, "Réglages › Catégories sans pictogrammes")
    a.no_errors("icônes")
    a.close()


def rest(a, cat, d="2026-11-15"):
    return a.js("const l = Object.values(D.A().bud).find(l => D.A().cat[l.cat]?.name === arg[0]); const x = D.lineAt(l, arg[1]); return x && x.rest;", [cat, d])


@test
def etat_prevue(br, url):
    """État « Prévue » choisi à la main : formulaire, modification groupée, rond de statut ; compté « à venir » dans les budgets, même total."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    lid = a.js("return Object.values(D.A().bud).find(l => D.A().cat[l.cat]?.name === 'Loisirs').id;")
    l = a.js("return D.A().bud[arg];", lid)
    acc = a.js("return D.A().bdg[arg].accounts[0];", l["budget"])
    tid = "tx_test_prevue"
    a.js("D.Store.put({k: 'tx', id: arg[0], account: arg[1], date: D.today(), name: 'Test prévue', amount: -25, splits: [{cat: arg[2], amount: -25}], st: 'saisie', pay: 'cb'});", [tid, acc, l["cat"]])
    a.wait(300)
    at = lambda: a.js("const x = D.lineAt(D.lineById(arg), D.today()); return [x.spent, x.plan, x.act];", lid)
    s0, p0, t0 = at()
    # formulaire : Plus d'options › Statut › Prévue
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]});", tid)
    a.wait(400)
    if pg.locator(".sheet .seg button", has_text="Prévue").count() == 0:
        pg.locator(".sheet button", has_text="Plus d'options").first.click()
        a.wait(300)
    pg.locator(".sheet .seg button", has_text="Prévue").first.click()
    pg.locator(".sheet .btn.pri").last.click()
    a.wait(500)
    check(a.js("return D.A().tx[arg].st;", tid) == "prevue", "formulaire : état %s" % a.js("return D.A().tx[arg].st;", tid))
    s1, p1, t1 = at()
    check(near(t1, t0) and near(s1, s0 - 25) and near(p1, p0 + 25), "budget : dépensé %s→%s, à venir %s→%s, total %s→%s" % (s0, s1, p0, p1, t0, t1))
    # la ligne s'affiche « prévue », et le rond la fait passer en créée
    a.js("D.NAV.push({v: 'acc', id: arg});", acc)
    a.wait(600)
    pg.click('[aria-label="Rechercher dans les opérations"]')
    a.wait(500)
    row = pg.locator(".row", has_text="Test prévue").first
    check("prévue" in row.inner_text(), "ligne sans « prévue » : %s" % row.inner_text())
    row.locator('button.st[aria-label^="Statut : Prévue"]').click()
    a.wait(300)
    check(a.js("return D.A().tx[arg].st;", tid) == "saisie", "rond de statut : pas repassée en créée")
    # modification groupée
    a.js("D.SHEET.open({type: 'bulk', ids: [arg]});", tid)
    a.wait(400)
    pg.locator(".sheet .seg button", has_text="Prévue").first.click()
    pg.locator(".sheet .link", has_text="Appliquer").click()
    a.wait(400)
    check(a.js("return D.A().tx[arg].st;", tid) == "prevue", "modification groupée : état %s" % a.js("return D.A().tx[arg].st;", tid))
    a.no_errors("état prévue")
    a.close()


@test
def budgets_par_compte(br, url):
    """Budgets : menu « Choisir un compte » (le compte et ses cartes, ou tous les comptes), choix retenu."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    pg.evaluate("location.hash = '#budgets'")
    a.wait(800)
    info = a.js("return D.budgets(true).map(b => [b.name, (b.accounts || []).map(id => D.A().acc[id].name)]);")
    names = [n for n, _ in info]
    check(all(n in a.body() for n in names), "tous les budgets au départ : %s" % names)
    joint = a.js("return Object.values(D.A().acc).find(x => x.name === 'Joint').id;")
    on_joint = [n for n, accs in info if not accs or "Joint" in accs or any(x.startswith("Carte Joint") for x in accs)]
    pg.locator('button.accpill[aria-label*="Tous les comptes"]').click()
    a.wait(400)
    sheet = pg.locator(".sheet").inner_text()
    check("Tous les comptes" in sheet and "Prêt" not in sheet, "menu des comptes : %s" % sheet[:300])
    pg.locator(".sheet .row", has_text="Joint").first.click()
    a.wait(500)
    body = a.body()
    shown = [n for n in names if pg.locator(".bprow", has_text=n).count()]
    check(sorted(shown) == sorted(on_joint) and len(shown) < len(names), "budgets du Joint : %s (attendu %s)" % (shown, on_joint))
    check(a.js("return D.S().bdgAcc;") == joint, "choix non retenu")
    a.no_errors("budgets du Joint")
    pg.reload()
    a.wait(1200)
    pg.evaluate("location.hash = '#budgets'")
    a.wait(800)
    check(pg.locator('button.accpill[aria-label*="Joint"]').count() == 1, "après réouverture, le Joint n'est plus choisi")
    pg.locator("button.accpill").first.click()
    a.wait(400)
    pg.locator(".sheet .row", has_text="Tous les comptes").first.click()
    a.wait(500)
    check(all(pg.locator(".bprow", has_text=n).count() for n in names) and a.js("return D.S().bdgAcc;") is None, "retour à tous les comptes")
    a.no_errors("budgets de tous les comptes")
    a.close()


@test
def restant_mois_suivant(br, url):
    """Fin du restant « le 24 du mois suivant » : l'accueil montre le solde prévu ce jour-là (débit carte du 4 compris), choix par compte."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    joint = a.js("return Object.values(D.A().acc).find(x => x.name === 'Joint').id;")
    a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', mainAcc: arg});", joint)
    pg.evaluate("location.hash = '#accueil'")
    a.wait(700)
    proj = lambda d: a.js("return Math.round((D.balance(arg[0], {upTo: arg[1]}) + D.occurrences(arg[1]).reduce((s, o) => s + D.amtFor(o, arg[0]), 0)) * 100) / 100;", [joint, d])
    g0 = a.js("const g = D.glanceState(arg); return [g.pe, g.eomB];", joint)
    check(g0[0] == "2026-11-30" and near(g0[1], proj("2026-11-30")), "avant : %s" % g0)
    pg.locator('button[aria-label^="Restant calculé jusqu"]').click()
    a.wait(400)
    pg.locator("#rs-d").select_option("25")
    pg.locator(".sheet .seg button", has_text="Le mois suivant").click()
    a.wait(200)
    check("24 déc." in pg.locator(".sheet").inner_text(), "aperçu : %s" % pg.locator(".sheet").inner_text()[:300])
    pg.locator(".sheet .btn.pri", has_text="Enregistrer").click()
    a.wait(600)
    acc = a.js("return D.A().acc[arg];", joint)
    check(acc.get("restNext") is True and acc.get("resetDay") == 25, "réglage : %s / %s" % (acc.get("restNext"), acc.get("resetDay")))
    g1 = a.js("const g = D.glanceState(arg); return [g.pe, g.eomB];", joint)
    card_debit = a.js("return D.occurrences('2026-12-24').filter(o => o.date === '2026-12-04' && D.amtFor(o, arg) < 0 && o.card).length;", joint)
    check(g1[0] == "2026-12-24" and near(g1[1], proj("2026-12-24")) and card_debit >= 1, "après : %s (attendu %s), débits carte du 4 déc. : %s" % (g1, proj("2026-12-24"), card_debit))
    body = a.body()
    check("jusqu'au 24 déc." in body, "accueil : %s" % body[:300])
    # le 26 novembre, toujours le 24 décembre ; le 1er décembre, le 24 janvier
    check(a.js("return [D.restEndOf(D.A().acc[arg], '2026-11-26'), D.restEndOf(D.A().acc[arg], '2026-12-01')];", joint) == ["2026-12-24", "2027-01-24"], "dates suivantes")
    # les autres comptes ne changent pas
    other = a.js("return D.accList().find(x => x.type === 'courant' && x.id !== arg).id;", joint)
    check(a.js("return D.restEndOf(D.A().acc[arg]);", other) == "2026-11-30", "un autre compte a changé")
    a.no_errors("restant au mois suivant")
    a.close()


@test
def alerte_cinquante_cinquante(br, url):
    """Alerte 50/50 : la ligne de la partenaire change → bandeau sur l'accueil, détail, message prêt à copier ; « C'est envoyé » le range jusqu'au prochain changement."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    j = a.acc_id("Joint")
    name = a.js("return D.halfName();")
    check(a.js("return D.half50Due();") is None, "alerte sans dépense 50/50")
    add = lambda tid, nm, d, v: a.js("const [j, id, nm, d, v] = arg; D.Store.put({k: 'tx', id, account: j, date: d, name: nm, amount: v, splits: [{amount: v, cat: null}], st: 'saisie', half: true});", [j, tid, nm, d, v])
    add("tx_t50_resto", "Restaurant", "2026-11-12", -80)
    a.wait(500)
    pg.evaluate("location.hash = '#accueil'")
    a.wait(600)
    ban = pg.locator("button.h50b")
    check(ban.count() == 1 and ("%s · 50/50 de novembre : 40,00" % name) in ban.inner_text().replace("\u202f", " ").replace("\xa0", " "), "bandeau : %s" % (ban.inner_text() if ban.count() else "absent"))
    a.no_errors("bandeau 50/50")
    ban.click()
    a.wait(500)
    fixed = a.js("return D.half50('2026-11').fixed;")
    msg = pg.locator("#h50m").input_value().replace("\u202f", " ").replace("\xa0", " ")
    when = a.js("return D.dayShort1(D.halfDate('2026-11'));").replace("\u202f", " ").replace("\xa0", " ")
    want0 = ("Virement de novembre : %s € le %s, dont 50/50 : 40,00 €\n" % ("{:.2f}".format(fixed + 40).replace(".", ","), when)) if abs(fixed) > 0.004 else "50/50 de novembre : 40,00 €, à virer le %s.\n" % when
    check(msg == "💕 My love,\n" + want0 + "· Restaurant, 12 nov. : 40 €\nMerci !", "message : %r" % msg)
    pg.locator(".sheet .btn", has_text="C'est envoyé").click()
    a.wait(500)
    check(pg.locator("button.h50b").count() == 0 and a.js("return !!D.S().half50Sent['2026-11'];"), "après « C'est envoyé », le bandeau reste")
    # nouvelle dépense : le bandeau revient avec l'écart et ce qui a changé
    add("tx_t50_cine", "Cinéma", "2026-11-20", -50)
    a.wait(500)
    t = pg.locator("button.h50b").inner_text().replace("\u202f", " ").replace("\xa0", " ")
    check("65,00" in t and "+25,00" in t and "Dépense ajoutée : Cinéma 20 nov." in t, "bandeau après ajout : %s" % t)
    pg.locator("button.h50b").click()
    a.wait(500)
    sh = pg.locator(".sheet").inner_text().replace("\u202f", " ").replace("\xa0", " ")
    check("Dernier envoi" in sh and "40,00" in sh and "Nouveau" in sh, "détail : %s" % sh[:300])
    msg = pg.locator("#h50m").input_value().replace("\u202f", " ").replace("\xa0", " ")
    check(msg.endswith("· Cinéma, 20 nov. : 25 € (nouveau)\n· Restaurant, 12 nov. : 40 €\nMerci !") and "mis à jour" in msg and "65,00 €" in msg and "+25,00" in msg and "toujours le" in msg, "message après ajout : %r" % msg)
    # copier : le presse-papiers reçoit le texte (modifié à la main)
    pg.context.grant_permissions(["clipboard-read", "clipboard-write"])
    pg.locator("#h50m").fill("Coucou !\n" + msg)
    pg.locator(".sheet .btn.pri", has_text="Copier le message").click()
    a.wait(400)
    clip = pg.evaluate("navigator.clipboard.readText()")
    check(clip.startswith("Coucou !") and "Cinéma, 20 nov." in clip, "presse-papiers : %r" % clip[:80])
    a.js("D.SHEET.close();")
    a.wait(300)
    check(pg.locator("button.h50b").count() == 1, "« Copier » ne doit pas ranger le bandeau")
    # dépense décochée : signalée comme retirée
    a.js("D.Store.put({...D.A().tx.tx_t50_resto, half: false});")
    a.wait(500)
    t = pg.locator("button.h50b").inner_text()
    check("Dépense retirée : Restaurant 12 nov." in t and "Dépense ajoutée : Cinéma" in t, "bandeau après retrait : %s" % t)
    # ligne de la partenaire validée : plus d'alerte pour ce mois
    ms = a.js("return Object.values(D.A().tx).filter(t => t.h50k === '2026-11' && t.h50s === 'her' && t.account === arg).map(t => t.id);", j)
    check(len(ms) == 1, "lignes de Claire de novembre : %s" % ms)
    for m in ms:
        a.js("D.Store.put({...D.A().tx[arg], st: 'pointee'});", m)
    a.wait(500)
    check(pg.locator("button.h50b").count() == 0, "alerte alors que la ligne est validée")
    a.no_errors("alerte 50/50")
    a.close()


@test
def previsions_variation(br, url):
    """Prévisions : sous le montant, l'écart avec la barre d'avant (entourée) ; v86 : plus de comparaison avec aujourd'hui, tendance et montants sur les barres."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    pg.evaluate("location.hash = '#prev'")
    a.wait(800)
    num = lambda s: float(re.sub(r"[^0-9,−-]", "", s.split(":")[-1]).replace("−", "-").replace(",", "."))
    bars = pg.locator("main section.card button[aria-pressed]")
    n = bars.count()
    check(n >= 12, "barres : %d" % n)
    def line():
        return pg.locator(".pvar").inner_text().replace("\u202f", " ").replace("\xa0", " ")
    for i in (3, 1):
        bars.nth(i).click()
        a.wait(300)
        v, w = num(bars.nth(i).get_attribute("aria-label")), num(bars.nth(i - 1).get_attribute("aria-label"))
        d = round(v - w, 2)
        txt = line()
        want = ("+" if d > 0 else "−") + "{:,.2f}".format(abs(d)).replace(",", " ").replace(".", ",")
        prev = bars.nth(i - 1).get_attribute("aria-label").split(" : ")[0]
        check(want in txt and ("par rapport au " + prev) in txt, "barre %d : %r (attendu %s par rapport au %s)" % (i, txt, want, prev))
        check(pg.locator(".pring").count() == 1, "barre d'avant non entourée")
    bars.nth(0).click()
    a.wait(300)
    check(pg.locator(".pvar").count() == 0 and pg.locator(".pring").count() == 0, "première barre : plus de comparaison avec aujourd'hui")
    # v86 (maquette A) : « il te restera », tendance, lignes repères, montants sur les barres, pastille du compte à sa couleur
    card = pg.locator("main section.card.rblock").inner_text().replace("\u202f", " ").replace("\xa0", " ")
    check("il te restera" in card and "chaque mois" in card or "stable" in card, "phrase de tendance : %r" % card[-200:])
    check(pg.locator("main .pbl").count() >= 3, "montants sur les barres : %d" % pg.locator("main .pbl").count())
    check("par rapport à aujourd'hui" not in a.body() and "Touche une barre" not in a.body(), "anciens textes encore là")
    check("tinted p-" in (pg.locator('header [aria-label^="Changer de compte"]').get_attribute("class") or ""), "pastille du compte sans sa couleur")
    pg.locator("main .seg button", has_text="24 mois").click(); a.wait(500)
    check(bars.count() >= 24 and a.js("return D.S().prevSpan;") == 24, "24 mois : %d barres" % bars.count())
    a.no_errors("prévisions, écart entre deux mois")
    a.close()


@test
def reglages_clarte(br, url):
    """Réglages (passage clarté) : carte d'état en haut, Organisation / Partage / Données, menus Compte joint et Importer."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    a.js("D.NAV.push({v: 'settings'});")
    a.wait(600)
    main = pg.inner_text("main")
    for h in ["Organisation", "Partage", "Données", "Compte joint", "Sauvegarde", "Importer", "Préférences"]:
        check(h.lower() in main.lower(), "Réglages : « %s » absent" % h)
    # v139 : plus de guide dans l'app
    check("guide" not in main.lower(), "Réglages : le guide est encore là")
    nh = a.js("return D.healthChecks().length;")
    st = pg.locator("button.st-card").inner_text()
    check(("à regarder" in st) if nh else ("Sauvegarde à faire" in st), "carte d'état (%d points) : %r" % (nh, st))
    # sauvegarde récente et rien à regarder : tout est en ordre
    a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', lastExport: D.today(), hIgnore: D.healthChecks().map(c => D.hKey(c))});")
    a.wait(400)
    if a.js("return D.healthChecks().length;") == 0:
        check("Tout est en ordre" in pg.locator("button.st-card").inner_text(), "tout est en ordre : %r" % pg.locator("button.st-card").inner_text())
    pg.locator("main button.row", has_text="Compte joint").click()
    a.wait(400)
    sh = pg.inner_text(".sheet")
    check("Remboursement 50/50" in sh and "Au prorata des salaires" in sh, "menu Compte joint : %r" % sh[:200])
    pg.locator(".sheet button.row", has_text="Remboursement 50/50").click()
    a.wait(500)
    check(pg.locator(".sheet").count() >= 1 and "50/50" in pg.inner_text(".sheet"), "fiche 50/50 non ouverte")
    a.js("D.SHEET.close();")
    a.wait(300)
    pg.locator("main button.row", has_text="Importer").click()
    a.wait(400)
    sh = pg.inner_text(".sheet")
    check("Depuis iCompta" in sh and "Fichier de ta banque" in sh, "menu Importer : %r" % sh[:200])
    a.no_errors("réglages")
    a.close()


@test
def accueil_comptes_sans_cartes(br, url):
    """v140 (maquette E) : l'accueil montre les comptes en cercles, jamais une carte ni un prêt ; toucher un petit cercle le passe en grand et ses budgets suivent ; « Voir le compte » ouvre sa page ; une carte choisie dans Prévisions laisse l'accueil sur son compte ; livret (v141) : même calcul que les autres comptes, une enveloppe lointaine n'est pas retirée avant sa date, la date se choisit."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    want = a.js("return D.accList().filter(x => ['courant', 'epargne', 'especes'].includes(x.type)).map(x => x.id);")
    shown = lambda: pg.locator("main [data-acc]").evaluate_all("l => l.map(e => e.dataset.acc)")
    cards = a.js("return D.accList().filter(x => ['carte', 'pret'].includes(x.type)).map(x => x.name);")
    seen = {}
    for nm in ("Courant", "Joint", "Livret"):
        a.pick(nm); a.wait(300)
        check(pg.locator("main .hbig").get_attribute("data-acc") == a.acc_id(nm), "%s pas en grand" % nm)
        check(sorted(shown()) == sorted(want), "comptes de l'accueil (%s) : %s" % (nm, shown()))
        t = pg.inner_text("main")
        check(not any(c in t for c in cards) and "débit le" not in t and "Solde validé" not in t, "carte, prêt ou solde validé sur l'accueil : %r" % t[:300])
        seen[nm] = pg.locator("main .bbubs .bpn").all_inner_texts()
        v = a.js("const x = D.A().acc[arg], g = D.glanceState(arg); return g.eomB;", a.acc_id(nm))
        f = ("−" if v < 0 else "") + "{:,}".format(int(abs(v) + 0.5)).replace(",", " ") + " €"
        check(f == norm(pg.locator("main .hb-v").inner_text()), "restant du %s : %r (attendu %s)" % (nm, pg.locator("main .hb-v").inner_text(), f))
        check(pg.locator("main .hb-d").inner_text().startswith("jusqu'au"), "date du restant absente")
    check(seen["Courant"] != seen["Joint"] or seen["Joint"] != seen["Livret"], "les budgets ne suivent pas le compte : %s" % seen)
    # livret (v141) : une enveloppe datée dans 200 jours, plus grosse que le solde, ne rend pas le restant négatif ; il suit la date choisie
    liv = a.acc_id("Livret")
    eur = lambda v: ("−" if v < -0.5 else "") + "{:,}".format(int(abs(v) + 0.5)).replace(",", " ") + " €"
    big = lambda: norm(pg.locator("main .hb-v").inner_text())
    before = big()
    a.js("""const f = D.addDays(D.today(), 200); return D.Store.bulk([['put', {k: 'cat', id: 'cat_hl', name: 'Réserve test', type: 'dep', parent: null}],
      ['put', {k: 'bdg', id: 'bdg_hl', name: 'Réserve test', accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 50}],
      ['put', {k: 'bud', id: 'bud_hl', budget: 'bdg_hl', cat: 'cat_hl', amount: 90000, income: false, first: f, once: false, start: D.dueStart(f, false), end: null, dur: {n: 1, u: 'y'}, carry: false, hist: [], dueSince: D.today()}]]);""", liv); a.wait(500)
    check(a.js("return D.lineAt(D.lineById('bud_hl'), D.today()).rest;") == 90000, "enveloppe de test pas en cours")
    check(big() == before and "Il manque" not in pg.locator("main .hbig").inner_text(), "enveloppe lointaine retirée trop tôt du livret : %s puis %s" % (before, big()))
    # un virement prévu le mois suivant : compté seulement si la date choisie va jusque-là
    a.js("""const [y, m] = D.today().split('-').map(Number), d = (m === 12 ? y + 1 : y) + '-' + String(m === 12 ? 1 : m + 1).padStart(2, '0') + '-10';
      return D.Store.put({k: 'tx', id: 'tx_hl', account: arg, date: d, name: 'Versement test', amount: 777, splits: [{amount: 777, cat: null}], st: 'prevue', pay: 'virement'});""", liv); a.wait(400)
    check(big() == before, "versement du mois suivant compté trop tôt")
    d0 = pg.locator("main .hb-d").inner_text()
    pg.click("main .hb-d"); a.wait(400)
    sh = pg.locator(".sheet").last
    sh.locator("#rs-d").select_option("25"); sh.locator(".seg button", has_text="Le mois suivant").click(); a.wait(200)
    sh.locator(".btn.pri", has_text="Enregistrer").click(); a.wait(600)
    d1 = pg.locator("main .hb-d").inner_text()
    check(d1 != d0 and "24" in d1, "date du livret pas changée : %s puis %s" % (d0, d1))
    v = a.js("return D.glanceState(arg).eomB;", liv)
    a.js("return D.Store.put({...D.A().tx.tx_hl, st: 'annulee'});"); a.wait(400)
    v2 = a.js("return D.glanceState(arg).eomB;", liv)
    check(abs(v - v2 - 777) < 0.01, "versement prévu pas compté à la date choisie : %s puis %s" % (v, v2))
    v = v2
    check(big() == eur(v), "livret à la date choisie : %s (attendu %s)" % (big(), eur(v)))
    # une carte choisie ailleurs : l'accueil reste sur le compte débité
    a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', mainAcc: arg});", a.acc_id("Carte Claire")); a.wait(400)
    check(pg.locator("main .hbig").get_attribute("data-acc") == a.acc_id("Joint"), "carte choisie : l'accueil devrait montrer le Joint")
    pg.click("main .hgo"); a.wait(600)
    check(pg.locator("header h1").inner_text() == "Joint" and "Solde validé" in pg.inner_text("main"), "« Voir le compte » n'ouvre pas la page du Joint")
    a.no_errors("accueil, comptes sans cartes")
    a.close()


@test
def echeance_date_de_fin(br, url):
    """Date de fin d'une échéance : plus aucune occurrence après (prévisions, prochaine date, terminée) ; visible dans l'échéancier ; au prorata, une échéance ne compte ni avant son début (mensuelle, annuelle lissée, ancienne échéance jamais passée) ni après sa fin."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    j, cour = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("""D.Store.put({k: 'sch', id: 'sch_t_fin', account: arg, name: 'Cours de piano', amount: -50, splits: [{amount: -50, cat: null}], freq: {n: 1, u: 'm'}, next: '2026-12-05', anchor: 5, start: '2026-12-05', end: '2027-02-05', left: null, auto: false, paused: false, skips: [], pay: 'prelevement'});""", cour)
    a.wait(300)
    occ = a.js("return D.occurrences('2027-12-31').filter(o => o.name === 'Cours de piano').map(o => o.date);")
    check(occ == ["2026-12-05", "2027-01-05", "2027-02-05"], "occurrences après la fin : %s" % occ)
    a.js("D.Store.put({...D.A().sch.sch_t_fin, next: '2027-03-05'});"); a.wait(200)
    check(a.js("return D.nextPending(D.A().sch.sch_t_fin);") is None, "prochaine date après la fin")
    a.js("D.Store.put({...D.A().sch.sch_t_fin, next: '2026-12-05'});"); a.wait(200)
    a.js("D.NAV.tab('echeancier')"); a.wait(400)
    a.pick("Courant")
    row = pg.locator("main button.row", has_text="Cours de piano").first
    check(row.count() == 1 and "jusqu'au 5 févr. 2027" in row.inner_text(), "fin absente de la ligne : %r" % (row.inner_text() if row.count() else None))
    row.click(); a.wait(400)
    check("Jusqu'à" in pg.locator(".sheet").inner_text() and "le 5 févr. 2027" in pg.locator(".sheet").inner_text(), "fin absente de la fiche")
    a.js("D.SHEET.close()"); a.wait(200)
    # prorata : échéance du joint de janvier à mars 2027
    a.js("D.NAV.push({v: 'joint'});"); a.wait(400)
    pg.click('main button:has-text("Configurer")'); a.wait(400)
    sh = pg.locator(".sheet")
    sh.locator("#pr-f").select_option(cour); sh.locator("#pr-n").fill("Claire"); sh.locator("#pr-m").fill("3000"); sh.locator("#pr-p").fill("2000")
    sh.locator('button:has-text("Enregistrer")').last.click(); a.wait(500)
    a.js("""D.Store.put({k: 'sch', id: 'sch_t_pr', account: arg, name: 'Travaux', amount: -300, splits: [{amount: -300, cat: null}], freq: {n: 1, u: 'm'}, next: '2027-01-10', anchor: 10, start: '2027-01-10', end: '2027-03-10', left: null, auto: false, paused: false, skips: [], prorata: true, pay: 'prelevement'});""", j)
    a.wait(300)
    has = lambda k: a.js("return D.prItems(arg).some(x => x.id === 'sch_t_pr');", k)
    check(not has("2026-12") and has("2027-01") and has("2027-03") and not has("2027-04"), "prorata hors période : déc %s janv %s mars %s avr %s" % (has("2026-12"), has("2027-01"), has("2027-03"), has("2027-04")))
    # annuelle qui commence en juin : lissée à partir de juin seulement ; mensuelle créée sans date de début et jamais passée : à partir de sa 1re date
    a.js("""D.Store.put({...D.A().sch.sch_t_pr, id: 'sch_t_an', name: 'Assurance', amount: -120, splits: [{amount: -120, cat: null}], freq: {n: 1, u: 'y'}, next: '2027-06-05', anchor: 5, start: '2027-06-05', end: null});
      D.Store.put({...D.A().sch.sch_t_pr, id: 'sch_t_old', name: 'Ancienne', next: '2027-06-05', anchor: 5, start: undefined, end: null});""")
    a.wait(300)
    has = lambda k, sid: a.js("return D.prItems(arg[0]).some(x => x.id === arg[1]);", [k, sid])
    check(not has("2027-05", "sch_t_an") and has("2027-06", "sch_t_an") and has("2027-09", "sch_t_an"), "annuelle lissée avant son début")
    check(not has("2026-12", "sch_t_old") and not has("2027-05", "sch_t_old") and has("2027-06", "sch_t_old"), "ancienne échéance comptée avant sa 1re date")
    a.no_errors("date de fin")
    a.close()


@test
def echeance_sauf_mois(br, url):
    """« Sauf en » : une échéance mensuelle qui saute août chaque année (Navigo) ; réglée dans Modifier ; aucune occurrence en août (prévisions, prochaine date après validation) ; ligne et fiche de l'échéancier ; au prorata, août compte 0 €."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    j, cour = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("""D.Store.put({k: 'sch', id: 'sch_t_nav', account: arg, name: 'Navigo', amount: -88.8, splits: [{amount: -88.8, cat: null}], freq: {n: 1, u: 'm'}, next: '2026-12-05', anchor: 5, start: '2026-12-05', end: null, left: null, auto: false, paused: false, skips: [], pay: 'prelevement'});""", cour)
    a.wait(300)
    a.js("D.SHEET.open({type: 'op', kind: 'sch', src: D.A().sch.sch_t_nav});"); a.wait(500)
    blk = pg.locator(".sheet .offm")
    check(blk.count() == 1 and "Sauf en" in blk.inner_text(), "bloc « Sauf en » absent")
    blk.locator('button[aria-label="Sauter août"]').click(); a.wait(200)
    check("11 mois sur 12" in blk.inner_text() and "Pas de prélèvement en août" in blk.inner_text(), "bloc après le choix : %r" % blk.inner_text())
    pg.locator('.sheet button:has-text("Enregistrer")').last.click(); a.wait(500)
    check(a.js("return D.A().sch.sch_t_nav.offM;") == [8], "mois sautés non enregistrés")
    check(pg.locator(".undobar").count() == 0 and "Annuler" not in pg.locator('[role="status"]').all_inner_texts().__str__(), "bandeau « Annuler » affiché après une modification")
    check(a.js("return D.Hist.list.length > 0;"), "modification absente de l'historique des annulations")
    occ = a.js("return D.occurrences('2027-12-31').filter(o => o.name === 'Navigo').map(o => o.date);")
    check(len(occ) == 12 and "2027-08-05" not in occ and "2027-07-05" in occ and "2027-09-05" in occ, "occurrences : %s" % occ)
    a.js("D.NAV.tab('echeancier')"); a.wait(400)
    a.pick("Courant")
    row = pg.locator("main button.row", has_text="Navigo").first
    check("sauf en août" in row.inner_text(), "ligne : %r" % row.inner_text())
    check("Navigo compté pour 11 mois sur 12" in pg.locator("main").inner_text(), "total du mois sans la mention 11/12")
    row.click(); a.wait(400)
    sh = pg.locator(".sheet")
    check("de chaque mois, sauf en août" in sh.inner_text() and sh.locator(".ystrip .c.off").count() == 1 and sh.locator(".ystrip .c").count() == 12, "fiche : %r" % sh.inner_text()[:200])
    a.js("D.SHEET.close()"); a.wait(200)
    # valider juillet : la prochaine date passe directement à septembre
    a.js("D.Store.put({...D.A().sch.sch_t_nav, next: '2027-07-05'});"); a.wait(200)
    a.js("D.Store.put({k: 'tx', id: 'tx_s_sch_t_nav_2027-07-05', account: arg, date: '2027-07-05', name: 'Navigo', amount: -88.8, splits: [{amount: -88.8, cat: null}], st: 'saisie'});", cour); a.wait(200)
    check(a.js("return D.nextPending(D.A().sch.sch_t_nav);") == "2027-09-05", "prochaine date après juillet : %s" % a.js("return D.nextPending(D.A().sch.sch_t_nav);"))
    # prorata : une échéance du joint sauf août compte 0 € en août
    a.js("D.NAV.push({v: 'joint'});"); a.wait(400)
    pg.click('main button:has-text("Configurer")'); a.wait(400)
    sh = pg.locator(".sheet")
    sh.locator("#pr-f").select_option(cour); sh.locator("#pr-n").fill("Claire"); sh.locator("#pr-m").fill("3000"); sh.locator("#pr-p").fill("2000")
    sh.locator('button:has-text("Enregistrer")').last.click(); a.wait(500)
    a.js("D.Store.put({...D.A().sch.sch_t_nav, id: 'sch_t_navj', account: arg, next: '2026-12-05', prorata: true});", j); a.wait(300)
    has = lambda k: a.js("return D.prItems(arg).some(x => x.id === 'sch_t_navj');", k)
    check(has("2027-07") and not has("2027-08") and has("2027-09"), "prorata en août : juil %s août %s sept %s" % (has("2027-07"), has("2027-08"), has("2027-09")))
    a.no_errors("sauf en")
    a.close()


@test
def barre_du_bas_apres_saisie(br, url):
    """Après une saisie validée, la barre du bas est entière ; si iOS laisse la page plus haute que l'écran (bogue après le clavier), la barre remonte d'autant ; clavier ouvert : rien ne bouge."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    a.pick("Courant")
    qk_open(a)
    qk_type(a, "12")
    pg.click('.wgo:has-text("Enregistrer")'); a.wait(400)
    check(pg.locator(".wiz").count() == 0 and pg.locator(".sheet").count() == 0, "la saisie ne s'est pas fermée")
    a.wait(800)
    vh = a.js("return window.visualViewport.height;")
    box = pg.locator(".tabbar").bounding_box()
    check(abs(box["y"] + box["height"] - vh) < 1.5, "barre du bas coupée après la saisie : %s / %s" % (box, vh))
    a.js("Object.defineProperty(window, 'innerHeight', {value: window.visualViewport.height + 40, configurable: true}); D.fitViewport();"); a.wait(300)
    box = pg.locator(".tabbar").bounding_box()
    check(a.js("return getComputedStyle(document.documentElement).getPropertyValue('--vvb').trim();") == "40px" and abs(box["y"] + box["height"] - (vh - 40)) < 1.5, "barre non recalée sur la partie visible : %s" % box)
    a.js("Object.defineProperty(window, 'innerHeight', {value: window.visualViewport.height + 300, configurable: true}); D.fitViewport();"); a.wait(300)
    check(a.js("return getComputedStyle(document.documentElement).getPropertyValue('--vvb').trim();") == "0px", "barre déplacée alors que le clavier est ouvert")
    a.js("delete window.innerHeight; D.fitViewport();"); a.wait(300)
    a.no_errors("barre du bas")
    a.close()


@test
def mise_a_jour(br, url):
    """Mise à jour : numéro identique dans l'app et sw.js ; « Rechercher » quand tout est à jour ; bandeau sur l'accueil et ligne des Réglages quand une version plus récente est en ligne ; « Mettre à jour » recharge l'app ; fenêtre « Nouveautés » une seule fois."""
    import re as _re
    sw = open(os.path.join(ROOT, "sw.js")).read()
    a = App(br, url)
    pg = a.pg
    ver = a.js("return D.APP_VERSION;")
    check(("pecule-v%d" % ver) in sw, "APP_VERSION %s différent de sw.js" % ver)
    a.import_ic(FICTIF)
    a.pick("Joint")
    a.wait(2600)
    check(pg.locator(".updb").count() == 0, "bandeau affiché sans nouvelle version")
    a.js("D.NAV.push({v: 'settings'})"); a.wait(500)
    check("Version %d" % ver in pg.locator(".upd-row").inner_text(), "ligne Mise à jour : %r" % pg.locator(".upd-row").inner_text())
    pg.locator(".upd-row .updr").click(); a.wait(800)
    check("Pécule est à jour (version %d)" % ver in a.body(), "pas de confirmation « à jour »")
    pg.route(_re.compile(r".*/sw\.js\?check=.*"), lambda r: r.fulfill(status=200, content_type="text/javascript", body='const CACHE = "pecule-v999";'))
    a.js("return D.updCheck(false);"); a.wait(500)
    t = pg.locator(".upd-row").inner_text()
    check("Version 999 disponible" in t and "Mettre à jour" in t, "nouvelle version dans Réglages : %r" % t)
    a.js("D.NAV.tab('comptes')"); a.wait(500)
    check(pg.locator("main .updb").count() == 1 and "Mettre à jour" in pg.locator("main .updb").inner_text(), "bandeau absent")
    check(pg.locator("main .updb").bounding_box()["y"] < pg.locator("main .hbig").bounding_box()["y"], "bandeau pas au-dessus du restant")
    pg.locator('.updb-x').click(); a.wait(300)
    check(pg.locator("main .updb").count() == 0, "« Plus tard » ne cache pas le bandeau")
    a.js("window.__avant = 1; D.UPD.hide = false; D.NAV.push({v: 'settings'})"); a.wait(400)
    pg.locator(".upd-row .updr").click(); a.wait(2500)
    check(a.js("return window.__avant === undefined;"), "« Mettre à jour » n'a pas rechargé l'app")
    pg.unroute(_re.compile(r".*/sw\.js\?check=.*"))
    check(pg.locator(".sheet").count() == 0, "fenêtre ouverte après le rechargement sans changement de version")
    a.js("localStorage.setItem('pecule-ver', String(arg - 1));", ver)
    pg.reload(); a.wait(1800)
    check(pg.locator('.sheet[aria-label="Pécule est à jour"]').count() == 1 and "Nouveautés" in a.body(), "fenêtre Nouveautés absente")
    pg.locator('.sheet .btn.pri', has_text="OK").click(); a.wait(400)
    check(pg.locator(".sheet").count() == 0, "OK ne ferme pas les nouveautés")
    pg.reload(); a.wait(1800)
    check(pg.locator(".sheet").count() == 0, "nouveautés montrées deux fois")
    a.no_errors("mise à jour")
    a.close()


@test
def design_enveloppes(br, url):
    """Maquette R : restant dans un bloc jaune, tuiles et budgets pastel, Prévisions dans le bloc jaune ; en clair et en sombre, le texte des boutons principaux reste lisible."""
    for dark in (False, True):
        a = App(br, url, dark=dark)
        a.import_ic(FICTIF)
        pg = a.pg
        a.pick("Joint")
        blk = pg.locator("main .hbig").first
        check(blk.count() == 1 and "Tu peux encore dépenser" in blk.inner_text(), "bloc du restant absent")
        check(pg.locator("main .hsm[class*=' p-']").count() == 2, "petits cercles des autres comptes : %d" % pg.locator("main .hsm").count())
        check(pg.locator("main .bpill.pc").count() >= 1, "budgets de l'accueil sans couleur")
        a.js("D.NAV.tab('budgets')"); a.wait(600)
        check(pg.locator(".bpoche.apoche[class*=' p-']").count() == pg.locator(".bpoche").count() > 0, "poches de budgets sans couleur")
        a.js("D.NAV.tab('prev')"); a.wait(600)
        check(pg.locator("main section.card.rblock button[aria-pressed]").count() > 0, "prévisions hors du bloc jaune")
        bg, fg = a.js("const b = document.querySelector('.tab-plus button'), c = getComputedStyle(b); return [c.backgroundColor, c.color];")
        check(bg != fg, "bouton + illisible (%s sur %s)" % (fg, bg))
        a.no_errors("design R" + (" sombre" if dark else ""))
        a.close()


@test
def accueil_bulles(br, url):
    """v125 (maquette A « les bulles »), v140 (maquette E) : le compte choisi dans un grand cercle à sa couleur, les autres comptes en petits cercles à droite, budgets en bulles (3 par ligne, anneau qui se vide, rose quand c'est dépassé) ; en clair et en sombre, sur le Courant (une carte) et le Joint (deux cartes)."""
    for dark in (False, True):
        a = App(br, url, dark=dark)
        a.import_ic(FICTIF)
        pg = a.pg
        a.js("""const cat = Object.values(D.A().cat).find(c => c.name === 'Courses').id;
          D.Store.bulk([['put', {k: 'tx', id: 'tx_bul_over', account: arg, date: D.today(), name: 'Gros plein test', amount: -2000, splits: [{cat, amount: -2000}], st: 'saisie', pay: 'cb'}]]);""", a.acc_id("Joint"))
        a.wait(300)
        nover = 0
        for acc in ("Courant", "Joint"):
            a.pick(acc); a.wait(400)
            box = pg.locator("main .hbig").bounding_box()
            check(abs(box["width"] - box["height"]) < 1 and abs(box["width"] - 224) < 2, "grand cercle pas rond ou pas à 224 px (%s) : %s" % (acc, box))
            for sel in (".hb-n", ".hb-l", ".hb-v", ".hb-d"):
                w = pg.locator("main .hbig " + sel).first.bounding_box()["width"]
                check(w <= 186, "%s touche le bord du cercle (%s) : %s px" % (sel, acc, w))
            for sm in pg.locator("main .hsm").all():
                b = sm.bounding_box()
                check(abs(b["width"] - b["height"]) < 1 and b["x"] >= box["x"] + box["width"] and b["x"] + b["width"] <= 390, "petit cercle mal placé (%s) : %s" % (acc, b))
                check(sm.locator(".hs-v").bounding_box()["width"] <= 92, "montant plus large que le petit cercle (%s)" % acc)
            bub = pg.locator("main .bbubs .bpill")
            if bub.count():
                c = bub.first.locator(".bb-c").bounding_box()
                check(abs(c["width"] - c["height"]) < 1 and c["width"] >= 90, "bulle pas ronde : %s" % c)
                cols = pg.locator("main .bbubs").evaluate("e => getComputedStyle(e).gridTemplateColumns.split(' ').length")
                check(cols == 3, "bulles pas 3 par ligne : %s" % cols)
            for i in range(bub.count()):
                b = bub.nth(i)
                if "dépassé" in b.inner_text():
                    st = b.evaluate("e => [e.className, getComputedStyle(e.querySelector('.bb-v')).color, getComputedStyle(e.querySelector('.bb-k')).color, getComputedStyle(document.body).getPropertyValue('--neg')]")
                    nover += 1
                    vw, cw = b.locator(".bb-v").bounding_box()["width"], b.locator(".bb-c").bounding_box()["width"]
                    check(vw <= cw - 22, "montant dépassé plus large que l'anneau : %s / %s" % (vw, cw))
                    check(" over" in st[0] and " p-rose" not in st[0] and st[1] != st[2], "budget dépassé : montant pas en rouge ou bulle recolorée : %s" % st)
            pg.screenshot(path=os.path.join(OUT, "accueil-bulles-%s-%s.png" % (acc.lower(), "sombre" if dark else "clair")), full_page=True)
        check(nover >= 1, "aucun budget dépassé vu (le cas de test n'a pas marché)")
        # v129 (piste C) : trois couleurs proches (bleu, turquoise, vert d'eau) gardent chacune leur fond
        fams = pg.evaluate("""() => ['#2F6FED', '#0EA5C6', '#13A38A'].map(c => { const k = pfam(c), d = document.createElement('div'); d.className = 'p-' + k; document.body.appendChild(d);
          const st = getComputedStyle(d), r = [k, st.getPropertyValue('--pb').trim(), st.getPropertyValue('--pc').trim()]; d.remove(); return r; })""")
        check(len(set(f[0] for f in fams)) == 3 and all(f[1] and f[2] for f in fams), "couleurs proches confondues : %s" % fams)
        for tab in ("Budgets", "Comptes"):
            pg.locator("nav button, nav a").filter(has_text=tab).first.click(); a.wait(500)
            pg.screenshot(path=os.path.join(OUT, "couleurs-%s-%s.png" % (tab.lower(), "sombre" if dark else "clair")), full_page=True)
        a.no_errors("accueil bulles" + (" sombre" if dark else ""))
        a.close()


@test
def accueil_enveloppe_prochaine(br, url):
    """v133 (maquette « accueil du LDDS ») : sur l'accueil, un budget à plusieurs enveloppes datées (Vacances : Hiver, Été) n'a qu'une bulle, qui montre la prochaine enveloppe à partir (son reste, son nom et sa date) ; l'écran Budgets garde toutes les enveloppes."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    a.js("""const t = D.today(), d1 = D.addDays(t, 60), d2 = D.addDays(t, 200), ops = [['put', {k: 'bdg', id: 'bdg_e_v', name: 'Séjours test', accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 40}]];
      for (const [id, n, amt, d] of [['a', 'Neige test', 500, d1], ['b', 'Plage test', 900, d2]]) {
        ops.push(['put', {k: 'cat', id: 'cat_e_' + id, name: n, type: 'dep', parent: null}]);
        ops.push(['put', {k: 'bud', id: 'bud_e_' + id, budget: 'bdg_e_v', cat: 'cat_e_' + id, amount: amt, income: false, first: d, once: false, start: D.dueStart(d, false), end: null, dur: {n: 1, u: 'y'}, carry: false, hist: []}]); }
      ops.push(['put', {k: 'tx', id: 'tx_e_a', account: arg, date: t, name: 'Forfait test', amount: -120, splits: [{amount: -120, cat: 'cat_e_a'}], st: 'pointee', pay: 'cb'}]);
      return D.Store.bulk(ops);""", liv); a.wait(500)
    a.pick("Livret"); a.wait(500)
    bub = pg.locator("main .bbubs .bpill", has_text="Séjours test")
    check(bub.count() == 1, "une seule bulle attendue pour le budget à deux enveloppes : %s" % bub.count())
    txt = norm(bub.inner_text())
    d1 = norm(a.js("return D.dayShort1(D.addDays(D.today(), 60));"))
    check("380 €" in txt and "Neige test · " + d1 in txt, "bulle : prochaine enveloppe attendue (380 €, Neige test · %s) : %r" % (d1, txt))
    check("Plage" not in txt and "1 280" not in txt, "la bulle ne doit pas additionner les enveloppes : %r" % txt)
    pg.screenshot(path=os.path.join(OUT, "accueil-enveloppe-prochaine.png"), full_page=True)
    a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', bdgAcc: arg}); D.NAV.tab('budgets')", liv); a.wait(600)
    mt = norm(pg.locator("main").inner_text())
    check("Neige test" in mt and "Plage test" in mt, "l'écran Budgets doit garder les deux enveloppes : %r" % mt[:400])
    a.no_errors("accueil enveloppe prochaine")
    a.close()


@test
def budget_reglages(br, url):
    """v142 (maquette B) : tous les réglages d'un budget sur une page de questions ; ouvrir ne change rien ; mois de départ et de fin, alerte, reste, comptes, plus d'options, plusieurs catégories, date à part, passage mensuel / annuel, suppression."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    cou = a.acc_id("Courant")
    a.js("""return D.Store.bulk([['put', {k: 'cat', id: 'c1', name: 'Pain test', type: 'dep', parent: null}], ['put', {k: 'cat', id: 'c2', name: 'Bus test', type: 'dep', parent: null}],
      ['put', {k: 'bdg', id: 'bg', name: 'Budget test', emoji: '🎯', accounts: [arg], remaining: true, remAcc: null, hidden: false, order: 40, start: '2026-11-01', end: null, warnAt: 80}],
      ['put', {k: 'bud', id: 'l1', budget: 'bg', cat: 'c1', amount: 90, income: false, start: '2026-11-01', end: null, dur: {n: 1, u: 'm'}, carry: false, hist: [{from: '2026-11-01', amount: 80}, {from: '2027-01-01', amount: 90}], ov: {'2026-12-01': 70}}]]);""", cou); a.wait(500)
    line = lambda i="l1": a.js("return D.A().bud[arg] || null;", i)
    bdg = lambda: a.js("return D.A().bdg.bg || null;")
    amt = lambda d, i="l1": a.js("return D.baseAmt(D.A().bud[arg[0]], arg[1]);", [i, d])
    bq = lambda q: pg.locator("main .bq", has_text=q)
    sheet = lambda: pg.locator(".sheet").last
    save = lambda: (sheet().locator(".btn.pri").click(), a.wait(600))
    a.js("D.NAV.push({v: 'budget', id: 'bg'})"); a.wait(500)
    l0, b0 = line(), bdg()
    pg.locator("main .prow", has_text="Réglages du budget").click(); a.wait(500)
    txt = norm(pg.locator("main").inner_text())
    for x in ["Combien ?", "80 € par mois", "Pour quoi ?", "Pain test", "payé avec Courant", "Quand ?", "Tous les mois", "depuis novembre 2026, sans fin", "Remis sur le compte", "À 80 % dépensés", "Plus d'options"]:
        check(x in txt, "« %s » absent des réglages : %s" % (x, txt))
    pg.screenshot(path=os.path.join(OUT, "budget-reglages.png"), full_page=True)
    # ouvrir puis enregistrer « Quand ? » sans rien toucher : aucun changement
    bq("Quand ?").click(); a.wait(400); save()
    check(line() == l0, "« Quand ? » enregistré sans changement a modifié la ligne : %s puis %s" % (l0, line()))
    # mois de départ plus tôt, fin choisie : jamais de jour, les montants déjà fixés restent
    bq("Quand ?").click(); a.wait(400)
    check(sheet().locator("input[type=date]").count() == 0, "un jour est demandé pour un budget mensuel")
    sheet().locator('[aria-label="octobre 2026"]').click(); a.wait(200)
    sheet().locator(".seg button", has_text="Choisir un mois").click(); a.wait(200)
    g = sheet().locator(".mgrid").last
    check(g.locator('[aria-label="septembre 2026"]').is_disabled(), "la fin peut précéder le début")
    g.locator('[aria-label="Année suivante"]').click(); a.wait(200)
    g.locator('[aria-label="février 2027"]').click(); a.wait(200)
    pg.screenshot(path=os.path.join(OUT, "budget-quand.png"))
    save()
    l = line()
    check((l["start"], l["end"]) == ("2026-10-01", "2027-02-28") and bdg()["start"] == "2026-10-01", "dates : %s" % l)
    check([amt(d) for d in ["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]] == [80, 80, 70, 90], "montants changés par le début avancé : %s" % l)
    check("depuis octobre 2026, jusqu'à fin février 2027" in norm(bq("Quand ?").inner_text()), "texte des dates : %s" % bq("Quand ?").inner_text())
    # alerte, reste, montant
    bq("Me prévenir").click(); a.wait(400)
    sheet().locator("[role=radio]", has_text="100 %").click(); a.wait(400)
    check(bdg()["warnAt"] == 100 and "100 %" in bq("Me prévenir").inner_text(), "alerte non changée")
    bq("Et s'il en reste").click(); a.wait(400)
    sheet().locator("[role=radio]", has_text="Gardé pour le mois suivant").click(); a.wait(400)
    check(line()["carry"] is True, "reste : choix non enregistré")
    bq("Combien").click(); a.wait(400)
    check("À partir de quand ?" in sheet().inner_text(), "« Combien ? » n'ouvre pas le montant")
    a.js("D.SHEET.close()"); a.wait(300)
    # deuxième catégorie : mêmes dates, total
    bq("Pour quoi").click(); a.wait(400)
    sheet().locator(".row", has_text="Ajouter une catégorie").click(); a.wait(400)
    sheet().locator("#ln-c").click(); a.wait(300)
    sheet().locator("button", has_text="Bus test").last.click(); a.wait(300)
    sheet().locator("#ln-a").fill("20"); save()
    a.js("D.SHEET.close()"); a.wait(400)
    l2 = a.js("return D.linesOf('bg').find(l => l.cat === 'c2');")
    check(l2 and l2["amount"] == 20 and (l2["start"], l2["end"]) == ("2026-10-01", "2027-02-28") and l2["carry"] is True, "nouvelle catégorie : %s" % l2)
    check("100 € par mois" in norm(bq("Combien").inner_text()) and pg.locator("main .bq-c").count() == 2, "total des catégories : %s" % norm(pg.locator("main").inner_text()))
    pg.screenshot(path=os.path.join(OUT, "budget-reglages-categories.png"), full_page=True)
    # une date à part pour une catégorie : l'autre ne bouge pas
    pg.locator("main .bq-c", has_text="Bus test").click(); a.wait(400)
    sheet().locator(".row", has_text="Donner une date à part").click(); a.wait(400)
    sheet().locator(".chip", has_text="Tous les ans").click(); a.wait(200)
    check("20 € par an" in norm(sheet().inner_text()), "changement de période non annoncé")
    save(); a.js("D.SHEET.close()"); a.wait(400)
    check(line(l2["id"])["dur"]["u"] == "y" and line()["dur"]["u"] == "m", "date à part : %s" % line(l2["id"]))
    check("Selon la catégorie" in bq("Quand ?").inner_text(), "dates différentes non signalées")
    bq("Quand ?").click(); a.wait(400)
    check(sheet().locator(".row").count() == 2, "« Quand ? » doit proposer chaque catégorie")
    a.js("D.SHEET.close()"); a.wait(300)
    # comptes
    bq("Pour quoi").locator(".bq-h").click(); a.wait(400)
    sheet().locator(".chip", has_text="Tous les comptes").click(); a.wait(300)
    check(bdg()["accounts"] == [], "comptes non changés")
    a.js("D.SHEET.close()"); a.wait(300)
    # plus d'options : nom, masquer
    pg.locator("main .bq-more").click(); a.wait(500)
    pg.screenshot(path=os.path.join(OUT, "budget-options.png"), full_page=True)
    pg.locator("#bo-n").fill("Quotidien test")
    pg.locator("main [role=switch]", has_text="Compter dans les Prévisions").click(); a.wait(400)
    check(bdg()["name"] == "Quotidien test" and bdg()["remaining"] is False, "options : %s" % bdg())
    pg.locator("#bo-n").fill("Quotidien bis"); a.js("D.NAV.pop()"); a.wait(400)
    check(bdg()["name"] == "Quotidien bis", "nom perdu en quittant l'écran : %s" % bdg()["name"])
    a.no_errors("réglages d'un budget")
    # un ancien début en cours de mois n'est pas changé en silence
    a.js("return D.Store.bulk([['del', D.A().bud[arg]], ['put', {...D.A().bud.l1, start: '2026-10-15', end: null}]]);", l2["id"]); a.wait(400)
    check("depuis le 15 octobre 2026" in norm(bq("Quand ?").inner_text()), "début au 15 : %s" % bq("Quand ?").inner_text())
    bq("Quand ?").click(); a.wait(400)
    check("le 15 octobre" in sheet().inner_text(), "début au 15 non expliqué"); save()
    check(line()["start"] == "2026-10-15", "début au 15 changé sans demande")
    # supprimer
    pg.locator("main .bq-del").click(); a.wait(400)
    sheet().locator(".btn", has_text="Supprimer").click(); a.wait(600)
    check(bdg() is None and line() is None, "budget non supprimé")
    check(a.body().count("Budgets") > 0, "retour à la liste des budgets")
    a.no_errors("budget supprimé")
    a.close()


@test
def enveloppe_datee(br, url):
    """Enveloppe datée (option A) : une ligne passée en « Date de dépense » ; ce qui reste est retiré à cette date dans les prévisions, une dépense rattachée s'en déduit (les 500 € ne comptent qu'une fois) ; une fois la période finie, le reste est réservé et Pécule demande quoi en faire : garder pour l'an prochain, mettre sur une autre enveloppe."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    a.js("""return D.Store.bulk([['put', {k: 'cat', id: 'cat_t_a', name: 'Ski', type: 'dep', parent: null}], ['put', {k: 'cat', id: 'cat_t_b', name: 'Cadeaux test', type: 'dep', parent: null}], ['put', {k: 'cat', id: 'cat_t_c', name: 'Fleurs test', type: 'dep', parent: null}],
      ['put', {k: 'bdg', id: 'bdg_t_v', name: 'Projets', accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 30}],
      ['put', {k: 'bud', id: 'bud_t_a', budget: 'bdg_t_v', cat: 'cat_t_a', amount: 500, income: false, start: D.today().slice(0, 8) + '01', end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}],
      ['put', {...D.S(), k: 'set', id: 'set_main', bdgAcc: arg}]]);""", liv); a.wait(400)
    due = a.js("return D.addDays(D.today(), 60);")
    # v142 : « Quand ? » › « À une date », chaque année
    a.js("D.NAV.push({v: 'bdgSet', id: 'bdg_t_v'})"); a.wait(400)
    pg.locator("main .bq", has_text="Quand ?").click(); a.wait(400)
    sh = pg.locator(".sheet").last
    sh.locator(".chip", has_text="À une date").click(); a.wait(200)
    check("500 € par an" in norm(sh.inner_text()) and sh.locator(".mgrid").count() == 0, "« Quand ? » : mode date de dépense mal affiché : %s" % norm(sh.inner_text()))
    sh.locator("#bw-d").fill(due); a.wait(200)
    sh.locator(".btn.pri", has_text="Enregistrer").click(); a.wait(600)
    l = a.js("return D.A().bud.bud_t_a;")
    check(l["first"] == due and l["dur"]["u"] == "y" and not l["once"] and l["dueSince"] == a.js("return D.today();") and l["start"] == a.js("return D.dueStart(arg, false);", due), "ligne datée : %s" % l)
    env = lambda: a.js("return D.occurrences(D.addDays(arg, 5)).filter(o => o.kind === 'bud' && o.line === 'bud_t_a').map(o => [o.date, o.amount, o.name]);", due)
    e0 = env()
    check(len(e0) == 1 and e0[0][0] == due and e0[0][1] == -500 and "(enveloppe)" in e0[0][2], "reste retiré à la date : %s" % e0)
    bal = lambda: a.js("const s = D.dailySeries([arg], D.today(), D.addDays(D.today(), 70)); return s.find(p => p[0] === D.addDays(D.today(), 60))?.[1];", liv)
    b0 = bal()
    a.js("return D.Store.put({k: 'tx', id: 'tx_t_loc', account: arg, date: D.addDays(D.today(), 50), name: 'Location test', amount: -200, splits: [{amount: -200, cat: 'cat_t_a'}], st: 'prevue', pay: 'virement'});", liv); a.wait(400)
    e1 = env()
    check(len(e1) == 1 and e1[0][1] == -300, "la dépense rattachée doit se déduire de l'enveloppe : %s" % e1)
    check(abs(bal() - b0) < 0.01, "les 500 € doivent compter une seule fois : %s puis %s" % (b0, bal()))
    a.js("D.NAV.tab('budgets')"); a.wait(600)
    check("le " in pg.locator("main .bprow", has_text="Projets").first.inner_text(), "date absente de la ligne du budget")
    # deux enveloppes dont la période est finie, avec un reste
    a.js("""const t = D.today(), f = D.addDays(t, -40), ops = [];
      for (const [id, c, amt, sp] of [['b', 'cat_t_b', 500, 380], ['c', 'cat_t_c', 100, 30]]) {
        ops.push(['put', {k: 'bud', id: 'bud_t_' + id, budget: 'bdg_t_v', cat: c, amount: amt, income: false, first: f, once: false, start: D.dueStart(f, false), end: null, dur: {n: 1, u: 'y'}, carry: false, hist: [], dueSince: D.addDays(t, -400)}]);
        ops.push(['put', {k: 'tx', id: 'tx_t_' + id, account: arg, date: D.addDays(f, -3), name: 'Achat ' + id, amount: -sp, splits: [{amount: -sp, cat: c}], st: 'pointee', pay: 'cb'}]); }
      return D.Store.bulk(ops);""", liv); a.wait(500)
    asks = a.js("return D.dueAsks().map(q => [q.l.id, q.rem]);")
    check(sorted(asks) == [["bud_t_b", 120], ["bud_t_c", 70]], "restes à décider : %s" % asks)
    pend = a.js("return D.occurrences(D.addDays(D.today(), 5)).filter(o => o.kind === 'bud' && /à décider/.test(o.name)).map(o => [o.line, o.date === D.today(), o.amount]);")
    check(sorted(pend) == [["bud_t_b", True, -120], ["bud_t_c", True, -70]], "restes réservés dès aujourd'hui : %s" % pend)
    a.js("D.NAV.tab('comptes')"); a.wait(200); a.js("D.NAV.tab('budgets')"); a.wait(600)
    ban = pg.locator(".prow", has_text="Cadeaux test")
    check(ban.count() == 1 and "120 € non dépensés" in norm(ban.inner_text()), "bandeau du reste absent : %s" % [norm(x) for x in pg.locator(".prow").all_inner_texts()])
    ban.click(); a.wait(500)
    sh = pg.locator(".sheet").last
    check(sh.locator('[role=radio][aria-checked=true]', has_text="Les remettre sur le").count() == 1, "le choix par défaut doit être de rendre l'argent au compte")
    sh.locator('[role=radio]', has_text="Les garder pour l'an prochain").click(); a.wait(200)
    sh.locator(".btn.pri", has_text="Valider").click(); a.wait(600)
    st = a.js("const l = D.lineById('bud_t_b'), x = D.lineAt(l, D.today()); return {done: l.done, mv: l.mv, bud: x.bud, ps: x.ps};")
    check(list(st["done"].values()) == ["keep"] and st["mv"] == {st["ps"]: 120} and st["bud"] == 620, "garder pour l'an prochain : %s" % st)
    pg.locator(".prow", has_text="Fleurs test").click(); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator('[role=radio]', has_text="Les mettre sur une autre enveloppe").click(); a.wait(200)
    sh.locator("#rs-to").select_option("bud_t_b"); a.wait(100)
    sh.locator(".btn.pri", has_text="Valider").click(); a.wait(600)
    st2 = a.js("const b = D.lineById('bud_t_b'), c = D.lineById('bud_t_c'); return {bud: D.lineAt(b, D.today()).bud, done: Object.values(c.done || {}), asks: D.dueAsks().length};")
    check(st2 == {"bud": 690, "done": ["move:bud_t_b"], "asks": 0}, "mettre sur une autre enveloppe : %s" % st2)
    check(pg.locator(".prow", has_text="non dépensés").count() == 0, "bandeau encore affiché après la décision")
    a.no_errors("enveloppe datée")
    a.close()


@test
def budget_annuel_date(br, url):
    """Budget annuel sans date : la vignette propose « Ajouter une date » (pas les budgets mensuels) ; la fiche part de la fin de la période, enregistre la date (chaque année), le reste est retiré à cette date et le budget s'affiche en ligne avec sa puce ; « Une seule fois » refuse une date passée."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    a.js("""const t = D.today(), m0 = D.addDays(t.slice(0, 8) + '01', -40).slice(0, 8) + '01', ops = [['put', {...D.S(), k: 'set', id: 'set_main', bdgAcc: arg}]];
      [['a', 'Cadeaux annuels', 300, 'y'], ['b', 'Sorties annuelles', 150, 'y'], ['c', 'Courses test', 400, 'm']].forEach(([id, n, amt, u], i) => {
        ops.push(['put', {k: 'cat', id: 'cat_y_' + id, name: n + ' cat', type: 'dep', parent: null}]);
        ops.push(['put', {k: 'bdg', id: 'bdg_y_' + id, name: n, accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 60 + i}]);
        ops.push(['put', {k: 'bud', id: 'bud_y_' + id, budget: 'bdg_y_' + id, cat: 'cat_y_' + id, amount: amt, income: false, start: m0, end: null, dur: {n: 1, u}, carry: false, hist: []}]); });
      return D.Store.bulk(ops);""", liv); a.wait(500)
    a.js("D.NAV.tab('budgets')"); a.wait(600)
    btn = lambda n: pg.locator('[aria-label="Ajouter une date à %s"]' % n)
    check(btn("Cadeaux annuels").count() == 1 and btn("Sorties annuelles").count() == 1, "bouton « Ajouter une date » absent des budgets annuels")
    check(btn("Courses test").count() == 0, "un budget mensuel ne doit pas proposer de date")
    btn("Cadeaux annuels").click(); a.wait(500)
    sh = pg.locator(".sheet").last
    pe = a.js("return D.lineAt(D.lineById('bud_y_a'), D.today()).pe;")
    check(sh.locator("#du-d").input_value() == pe, "la date doit partir de la fin de la période : %s / %s" % (sh.locator("#du-d").input_value(), pe))
    check("300 € par an" in norm(sh.inner_text()), "fiche : montant par an absent")
    due = a.js("return D.addDays(D.today(), 40);")
    sh.locator("#du-d").fill(due); a.wait(200)
    sh.locator(".btn.pri", has_text="Enregistrer").click(); a.wait(600)
    l = a.js("return D.A().bud.bud_y_a;")
    check(l["first"] == due and not l["once"] and l["dur"] == {"n": 1, "u": "y"} and not l["carry"] and l["dueSince"] == a.js("return D.today();") and l["start"] == a.js("return D.dueStart(arg, false);", due), "ligne datée : %s" % l)
    occ = a.js("return D.occurrences(D.addDays(arg, 5)).filter(o => o.kind === 'bud' && o.line === 'bud_y_a').map(o => [o.date, o.amount]);", due)
    check(occ == [[due, -300]], "reste retiré à la date : %s" % occ)
    check(btn("Cadeaux annuels").count() == 0, "le bouton doit disparaître une fois la date choisie")
    card = pg.locator("main .bprow", has_text="Cadeaux annuels")
    check(card.count() == 1 and "le " in norm(card.inner_text()) and "300 €" in norm(card.inner_text()), "ligne du budget daté : %s" % [norm(x) for x in card.all_inner_texts()])
    check("il reste" in norm(card.inner_text()) and "sur 300" in norm(card.inner_text()), "v100 : budget daté sans « il reste » ni « sur » : %s" % norm(card.inner_text()))
    # « Une seule fois » : pas de date passée
    btn("Sorties annuelles").click(); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".seg button", has_text="Une seule fois").click(); a.wait(150)
    sh.locator("#du-d").fill(a.js("return D.addDays(D.today().slice(0, 8) + '01', -20);")); a.wait(150)
    sh.locator(".btn.pri", has_text="Enregistrer").click(); a.wait(300)
    check("Choisis une date à venir" in sh.inner_text(), "date passée acceptée en « Une seule fois »")
    check(not a.js("return D.A().bud.bud_y_b.first;"), "la ligne ne doit pas changer après une erreur")
    a.no_errors("budget annuel daté")
    a.close()


@test
def valider_date_future(br, url):
    """Valider une opération datée après aujourd'hui : « Passée à la banque aujourd'hui ? » ; « Garder » ne change rien (pas dans le solde validé), « La dater d'aujourd'hui » la compte tout de suite ; même question depuis la fiche ; achat par carte : date de débit gardée ; rien pour une opération déjà datée."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    cour, carte = a.acc_id("Courant"), a.acc_id("Carte Perso")
    tm, t0 = a.js("return D.addDays(D.today(), 1);"), a.js("return D.today();")
    a.js("""return D.Store.bulk([['put', {k: 'tx', id: 'tx_f_sal', account: arg[0], date: arg[2], name: 'Salaire test', amount: 2000, splits: [{amount: 2000, cat: null}], st: 'saisie', pay: 'virement'}],
      ['put', {k: 'tx', id: 'tx_f_cb', account: arg[1], date: arg[2], name: 'Achat test', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', pay: 'cb'}],
      ['put', {k: 'tx', id: 'tx_f_old', account: arg[0], date: D.addDays(D.today(), -2), name: 'Ancienne test', amount: -10, splits: [{amount: -10, cat: null}], st: 'saisie', pay: 'cb'}]]);""", [cour, carte, tm]); a.wait(400)
    val = lambda: a.js("return D.balance(arg, {cleared: true});", cour)
    v0 = val()
    sheet = lambda: pg.locator(".sheet", has_text="Passée à la banque aujourd'hui ?")
    a.js("D.NAV.push({v: 'acc', id: arg});", cour); a.wait(600)
    pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(500)
    pg.locator(".row", has_text="Salaire test").first.locator("button.st").click(); a.wait(500)
    check(sheet().count() == 1 and "Salaire test" in sheet().inner_text(), "question absente après le rond de statut")
    sheet().locator(".btn", has_text="Garder le").click(); a.wait(400)
    t = a.js("return D.A().tx.tx_f_sal;")
    check(t["st"] == "pointee" and t["date"] == tm and near(val(), v0), "« Garder » : %s, solde %s/%s" % (t, val(), v0))
    a.js("return D.Store.put({...D.A().tx.tx_f_sal, st: 'saisie'});"); a.wait(300)
    pg.locator(".row", has_text="Salaire test").first.locator("button.st").click(); a.wait(500)
    sheet().locator(".btn.pri").click(); a.wait(500)
    t = a.js("return D.A().tx.tx_f_sal;")
    check(t["st"] == "pointee" and t["date"] == t0 and near(val(), v0 + 2000), "« La dater d'aujourd'hui » : %s, solde %s" % (t, val()))
    # opération déjà datée : pas de question
    pg.locator(".row", has_text="Ancienne test").first.locator("button.st").click(); a.wait(500)
    check(sheet().count() == 0 and a.js("return D.A().tx.tx_f_old.st;") == "pointee", "question posée pour une opération déjà datée")
    # depuis la fiche, sur une carte : date de débit gardée
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx.tx_f_cb});"); a.wait(500)
    pg.locator('.sheet [role=switch]:has-text("Déjà passée à la banque")').click(); a.wait(200)
    pg.locator(".sheet .link", has_text="Enregistrer").first.click(); a.wait(600)
    check(sheet().count() == 1 and "débit de la carte ne change pas" in sheet().inner_text(), "question absente après la fiche (carte)")
    sheet().locator(".btn.pri").click(); a.wait(500)
    t = a.js("return D.A().tx.tx_f_cb;")
    check(t["st"] == "pointee" and t["date"] == t0 and t["vdate"] == tm, "achat par carte daté d'aujourd'hui, débit gardé : %s" % t)
    a.no_errors("valider une opération datée après aujourd'hui")
    a.close()


@test
def montant_fiche_entier(br, url):
    """Fiche de saisie : le grand montant s'affiche en entier (ni rogné ni collé au « € ») et avec ses centimes (58,10 et non 58,1)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    a.js("return D.Store.put({k: 'tx', id: 'tx_f_amt', account: arg, date: D.today(), name: 'Montant test', amount: -58.10, splits: [{amount: -58.10, cat: null}], st: 'saisie', pay: 'cb'});", liv); a.wait(300)
    for v, want in [(None, "58,10"), ("1234,5", "1234,50"), ("12", "12"), ("98765,43", "98765,43")]:
        a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx.tx_f_amt});"); a.wait(500)
        el = pg.locator("#op-amt")
        if v: el.fill(v); el.evaluate("e => e.blur()"); a.wait(250)
        m = el.evaluate("e => { const z = e.parentElement.querySelector('.famt-sz'); return [e.value, e.scrollWidth, e.clientWidth, z.scrollWidth, z.clientWidth]; }")
        check(m[0] == want, "montant affiché %r au lieu de %r" % (m[0], want))
        check(m[1] <= m[2] and m[3] <= m[4], "montant rogné (%s) : champ %s/%s, gabarit %s/%s" % (want, m[1], m[2], m[3], m[4]))
        pg.keyboard.press("Escape"); a.js("D.SHEET.close && D.SHEET.close();"); a.wait(300)
    a.no_errors("montant de la fiche")
    a.close()


@test
def budgets_ordre(br, url):
    """Budgets › « Réorganiser » : ↑/↓ change l'ordre des vignettes parmi celles du même compte, et l'ordre est gardé."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    a.js("""const ops = []; ['Alpha', 'Bravo', 'Charlie'].forEach((n, i) => { ops.push(['put', {k: 'bdg', id: 'bdg_o_' + i, name: n, accounts: [arg], remaining: true, hidden: false, order: 50 + i}]);
      ops.push(['put', {k: 'bud', id: 'bud_o_' + i, budget: 'bdg_o_' + i, cat: null, amount: 100, income: false, start: D.today().slice(0, 8) + '01', end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}]); });
      ops.push(['put', {...D.S(), k: 'set', id: 'set_main', bdgAcc: arg}]); return D.Store.bulk(ops);""", liv); a.wait(500)
    a.js("D.NAV.tab('budgets')"); a.wait(600)
    names = lambda: [x for x in a.js("return [...document.querySelectorAll('main .bprow .bp-n')].map(e => e.textContent.trim());") if x in ("Alpha", "Bravo", "Charlie")]
    check(names() == ["Alpha", "Bravo", "Charlie"], "ordre de départ : %s" % names())
    pg.locator('[aria-label="Plus d\'actions"]').click(); a.wait(400)
    pg.locator(".sheet .row", has_text="Réorganiser").click(); a.wait(500)
    check(pg.locator('[aria-label="Monter Alpha"]').is_disabled(), "le premier budget peut encore monter")
    pg.click('[aria-label="Monter Charlie"]'); a.wait(400)
    pg.click('[aria-label="Monter Charlie"]'); a.wait(400)
    pg.click('[aria-label="Terminer la réorganisation"]'); a.wait(500)
    check(names() == ["Charlie", "Alpha", "Bravo"], "ordre après ↑ ↑ : %s" % names())
    a.js("D.NAV.tab('comptes')"); a.wait(300); a.js("D.NAV.tab('budgets')"); a.wait(600)
    check(names() == ["Charlie", "Alpha", "Bravo"], "ordre non gardé : %s" % names())
    a.no_errors("ordre des budgets")
    a.close()


@test
def regrouper_budgets(br, url):
    """Trois budgets annuels sur la même catégorie « Vacances » (cas réel) : une dépense sans budget précis est déduite des trois. Budgets › « Regrouper » : un budget, une sous-catégorie par ancien budget, l'échéance rattachée suit sa ligne, la dépense à classer va dans le séjour choisi, chaque enveloppe n'est plus consommée que par ses dépenses ; la fiche et le + demandent « Pour quel séjour ? »."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    a.js("""const t = D.today(), y = Number(t.slice(0, 4)), nx = D.addDays(t, 60), ops = [['put', {k: 'cat', id: 'cat_t_vac', name: 'Vacances', type: 'both', parent: null, color: '#5B6B8C'}]];
      for (const [id, n, m, amt] of [['h', 'Vacances d’hiver', 3, 500], ['p', 'Vacances de printemps', 5, 400], ['e', 'Vacances d’été', 7, 3000]]) {
        const st = (y - 1) + '-' + String(m).padStart(2, '0') + '-01';
        ops.push(['put', {k: 'bdg', id: 'bdg_t_' + id, name: n, accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 20, start: st, end: null}]);
        ops.push(['put', {k: 'bud', id: 'bud_t_' + id, budget: 'bdg_t_' + id, cat: 'cat_t_vac', amount: amt, income: false, start: st, end: null, dur: {n: 1, u: 'y'}, carry: false, hist: []}]); }
      ops.push(['put', {k: 'sch', id: 'sch_t_loc', account: arg, name: 'Location été', amount: -1200, splits: [{amount: -1200, cat: 'cat_t_vac', bdg: 'bdg_t_e'}], freq: {n: 1, u: 'y'}, next: nx, anchor: Number(nx.slice(8)), start: nx, end: null, left: null, auto: false, paused: false, skips: [], pay: 'virement'}]);
      ops.push(['put', {k: 'tx', id: 'tx_t_ski', account: arg, date: D.addDays(t, 20), name: 'Forfaits ski', amount: -100, splits: [{amount: -100, cat: 'cat_t_vac'}], st: 'prevue', pay: 'cb'}]);
      return D.Store.bulk(ops);""", liv); a.wait(600)
    rest = lambda: a.js("const t = D.today(); return Object.fromEntries(Object.values(D.A().bud).filter(l => /^bud_t_/.test(l.id)).map(l => [l.id.slice(6), D.lineAt(D.linesOf(l.budget).find(x => x.id === l.id), t)?.rest]));")
    r0 = rest()
    check(r0 == {"h": 400, "p": 300, "e": 1700}, "avant : la dépense sans budget devait être déduite des trois enveloppes : %s" % r0)
    check(len(a.js("return D.bdgGroups();")) == 1, "groupe de budgets non détecté")
    a.js("D.NAV.tab('budgets')"); a.wait(600)
    ban = pg.locator(".prow", has_text="3 budgets suivent la catégorie Vacances")
    check(ban.count() == 1, "bandeau « Regrouper » absent")
    ban.click(); a.wait(500)
    sh = pg.locator(".sheet").last
    names = [sh.locator(".grp-row input").nth(i).input_value() for i in range(sh.locator(".grp-row input").count())]
    check(sorted(names) == ["Hiver", "Printemps", "Été"], "noms proposés : %s" % names)
    sel = sh.locator('select[aria-label="Ligne pour Forfaits ski"]')
    check(sel.count() == 1 and sel.evaluate("e => e.selectedOptions[0].textContent") == "Hiver", "dépense à classer absente ou mauvais séjour proposé")
    sel.select_option(label="Printemps"); a.wait(200)
    sh.locator(".btn.pri", has_text="Regrouper").click(); a.wait(1200)
    st = a.js("""const A = D.A(), sub = Object.fromEntries(Object.values(A.cat).filter(c => c.parent === 'cat_t_vac').map(c => [c.name, c.id]));
      const b = Object.values(A.bdg).filter(x => x.name === 'Vacances');
      return {sub, nb: b.length, old: ['h', 'p', 'e'].filter(k => A.bdg['bdg_t_' + k]).length, lines: Object.values(A.bud).filter(l => /^bud_t_/.test(l.id)).map(l => [l.id.slice(6), l.budget === b[0]?.id, A.cat[l.cat]?.name]),
        loc: A.sch.sch_t_loc.splits[0], ski: A.tx.tx_t_ski.splits[0], grp: D.bdgGroups().length,
        rem: D.occurrences(D.addDays(D.today(), 400)).filter(o => o.kind === 'bud' && o.account === arg).map(o => o.name)};""", liv)
    check(sorted(st["sub"]) == ["Hiver", "Printemps", "Été"] and st["nb"] == 1 and st["old"] == 0 and st["grp"] == 0, "regroupement : %s" % st)
    check(sorted(st["lines"]) == [["e", True, "Été"], ["h", True, "Hiver"], ["p", True, "Printemps"]], "lignes : %s" % st["lines"])
    check(st["loc"]["cat"] == st["sub"]["Été"] and "bdg" not in st["loc"], "échéance rattachée : %s" % st["loc"])
    check(st["ski"]["cat"] == st["sub"]["Printemps"], "dépense classée : %s" % st["ski"])
    check(any(n == "Budget Vacances · Hiver (reste)" for n in st["rem"]), "nom des lignes de reste : %s" % st["rem"][:4])
    r1 = rest()
    check(r1 == {"h": 500, "p": 300, "e": 1800}, "après : chaque enveloppe ne compte que ses dépenses : %s" % r1)
    a.js("D.NAV.tab('budgets')"); a.wait(600)
    wide = pg.locator(".bprow", has_text="Vacances")
    check(wide.count() == 1 and "3 enveloppes" in wide.inner_text(), "ligne Vacances sans ses 3 séjours : %s" % (wide.inner_text() if wide.count() else None))
    # v100 : comme les autres budgets, « il reste », la barre et « dépensés sur »
    wt = " ".join(wide.inner_text().split())
    check("il reste" in wt and " sur " in wt and wide.locator(".bbar").count() >= 1, "v100 : ligne Vacances sans « il reste », barre ou « sur » : %s" % wt)
    # v101 : sous le total, une ligne par enveloppe, comme les autres budgets ; la toucher ouvre son détail
    envs = pg.locator('.bp-envs[aria-label="Enveloppes de Vacances"] .bp-env')
    et = [" ".join(envs.nth(i).inner_text().split()) for i in range(envs.count())]
    check(len(et) == 3 and all("il reste" in x and " sur " in x for x in et) and envs.locator(".bbar").count() == 3, "v101 : lignes des enveloppes : %s" % et)
    check(any(x.startswith("Été") and "1 800 € il reste" in x and "1 200 € à venir sur 3 000 €" in x for x in et), "v101 : enveloppe Été : %s" % et)
    check(any(x.startswith("Hiver") and "500 € il reste" in x and "rien de dépensé sur 500 €" in x for x in et), "v101 : enveloppe Hiver : %s" % et)
    envs.filter(has_text="Printemps").click(); a.wait(500)
    check("Printemps" in pg.locator(".top").first.inner_text(), "v101 : la ligne Printemps n'ouvre pas son détail")
    a.js("D.NAV.tab('budgets')"); a.wait(400)
    # fiche : catégorie Vacances → « Pour quel séjour ? »
    a.js("D.SHEET.open({type: 'op', kind: 'tx', acc: arg})", liv); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator("#op-amt").fill("45"); sh.locator("#op-name").fill("Luge")
    sh.locator("#op-cat").click(); a.wait(300)
    sh.locator(".frow-grid .catbtn", has_text="Vacances").first.click(); a.wait(300)
    check(sh.locator(".fkids").count() == 1 and "Pour quel séjour ?" in sh.locator(".fkids").inner_text(), "question « Pour quel séjour ? » absente de la fiche")
    sh.locator(".chip-k", has_text="Hiver").click(); a.wait(200)
    check("Vacances › Hiver" in sh.locator(".fkh").inner_text(), "séjour non choisi dans la fiche")
    sh.locator(".btn.pri").last.click(); a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Luge');")
    check(t and t["splits"][0]["cat"] == st["sub"]["Hiver"], "fiche : opération enregistrée %s" % t)
    # + : Vacances, puis le séjour ; les séjours ne sont pas dans les pastilles
    qk_open(a)
    qk_type(a, "28")
    qk_acc(a, value=liv)
    qk_tok(a, "cat")
    check(pg.locator('.wiz [aria-label="Catégories"] .chip:text-is("Hiver")').count() == 0, "les séjours sont dans les pastilles des catégories")
    qk_cat(a, "Vacances")
    check("Pour quel séjour ?" in pg.locator(".wiz").inner_text(), "+ : question « Pour quel séjour ? » absente")
    pg.locator(".wiz .fkids .chip-k", has_text="Été").click(); a.wait(300)
    check("Vacances › Été" in pg.locator(".wiz .fkh").inner_text(), "+ : séjour non choisi")
    pg.click('.wgo:has-text("Enregistrer")'); a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(t => t.amount === -28);")
    check(t and t["splits"][0]["cat"] == st["sub"]["Été"], "+ : opération enregistrée %s" % t)
    a.no_errors("regrouper")
    a.close()


@test
def soldes_courants_ordre(br, url):
    """Opérations d'un compte sur 12 mois, triées des plus anciennes aux plus récentes puis l'inverse : le solde « puis … » de chaque ligne = celui de la ligne d'avant + son montant, même avec plusieurs opérations prévues le même jour (cas réel d’un livret)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    a.js("""for (const [id, n, v] of [['sch_t_o1', 'Épargne', 1000], ['sch_t_o2', 'Voyage', -900], ['sch_t_o3', 'Cadeau', -50]])
      D.Store.put({k: 'sch', id, account: arg, name: n, amount: v, splits: [{amount: v, cat: null}], freq: {n: 1, u: 'm'}, next: '2026-12-01', anchor: 1, start: '2026-12-01', end: null, left: null, auto: false, paused: false, skips: [], pay: 'prelevement'});""", liv)
    num = lambda x: None if not x else float(x.replace("puis", "").replace("\u202f", "").replace("\xa0", "").replace(" ", "").replace("€", "").replace("−", "-").replace("+", "").replace(",", "."))
    for srt in ("da", "dd"):
        a.js("D.Store.put({...D.S(), accSort: arg, planUntil: 'm12'});", srt); a.wait(300)
        a.js("D.NAV.push({v: 'acc', id: arg});", liv); a.wait(500)
        pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(600)
        rows = a.js("return [...document.querySelectorAll('main .card .row')].map(r => { const am = r.querySelector('.amt'); return [(r.querySelector('.t1') || r).textContent.trim(), am ? am.childNodes[0].textContent : null, am?.querySelector('small')?.textContent || null]; }).filter(x => x[2]);")
        if srt == "dd": rows = rows[::-1]
        check(len(rows) > 20, "trop peu de lignes (%d)" % len(rows))
        bad = [(n, v, r) for (pn, pv, pr), (n, v, r) in zip(rows, rows[1:]) if abs(num(pr) + num(v) - num(r)) > 0.005]
        check(not bad, "tri %s : sous-totaux incohérents %s" % (srt, bad[:3]))
        a.js("D.NAV.tab('comptes')"); a.wait(300)
    a.no_errors("ordre des soldes")
    a.close()


@test
def accueil_a_valider_lien(br, url):
    """v124 : plus de liste d'opérations sur l'accueil. v132 (Nicolas) : plus de « N à valider › » sous le solde validé, même avec des opérations à valider."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    a.pick("Joint")
    j = a.acc_id("Joint")
    a.js("""const t = D.today();
      D.Store.put({k: 'tx', id: 'tx_t_av1', account: arg, date: D.addDays(t, -6), name: 'Cantine test', amount: -45, splits: [{amount: -45, cat: null}], st: 'saisie'});""", j)
    a.wait(600)
    check(pg.locator("main .dops").count() == 0 and pg.locator("main", has_text="Ce qui arrive").count() == 0, "liste « Ce qui arrive » encore sur l'accueil")
    check(pg.locator("main .kval").count() == 0 and "à valider" not in pg.inner_text("main section"), "« à valider » encore sur l'accueil")
    a.no_errors("accueil, sans à valider")
    a.close()


@test
def comptes_solde_valide_cartes(br, url):
    """Écran Comptes (v80) : chaque carte affiche son prochain débit et sa date (v112 : sous le nom ; en gros, son encours validé) ; sa page garde le solde validé en tête (v48)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    c = a.acc_id("Carte Joint")
    a.js("D.Store.put({k: 'tx', id: 'tx_t_cb_val', account: arg, date: D.today(), name: 'Achat à valider', amount: -12.34, splits: [{amount: -12.34, cat: null}], st: 'saisie'});", c)
    a.wait(400)
    val, enc = a.js("return [D.balance(arg, {cleared: true}), D.balance(arg)];", c)
    check(abs(val - enc) > 0.004, "la carte devrait avoir une opération à valider")
    pg.evaluate("location.hash = '#mes'")
    a.wait(600)
    row = pg.locator("button.arow", has_text="Carte Joint").first.inner_text().replace("\u202f", " ").replace("\xa0", " ")
    nxt = a.js("const o = D.occurrences(D.addDays(D.today(), 40)).find(x => x.card === arg); return o ? [o.amount, o.date] : null;", c)
    fm = lambda v: ("−" if v < 0 else "") + "{:,.2f}".format(abs(v)).replace(",", " ").replace(".", ",")
    check(nxt and fm(nxt[0]) in row and "Débit le" in row, "ligne de la carte : %r (attendu le prochain débit %s)" % (row, nxt))
    # v112 : en gros, l'encours validé (comme la banque) ; l'achat à valider n'y est pas
    amt = pg.locator("button.arow", has_text="Carte Joint").first.locator(".amt").inner_text().replace("\u202f", " ").replace("\xa0", " ")
    check(fm(val) in amt and fm(enc) not in amt, "montant de la carte : %r (attendu l'encours validé %s, pas %s)" % (amt, fm(val), fm(enc)))
    want = fm(val)
    a.js("D.NAV.push({v: 'acc', id: arg});", c)
    a.wait(500)
    hero = pg.inner_text("section.acc-hero").replace("\u202f", " ").replace("\xa0", " ")
    check("Solde validé" in hero and want in hero and "Encours" in hero, "en-tête de la carte : %r" % hero[:200])
    a.no_errors("comptes, solde validé des cartes")
    a.close()


@test
def comptes_poches(br, url):
    """v80 (maquette « A + B ») : écran Comptes en poches de couleur ; en haut ce qu'il y a à la banque et le débit des cartes ; plus de thème, de « Nouveau compte » ni de Personnes."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    pg.evaluate("location.hash = '#mes'")
    a.wait(600)
    norm = lambda s: s.replace("\u202f", " ").replace("\xa0", " ")
    info = a.js("""const t = D.today(), occ = D.occurrences(D.addDays(t, 40)), L = D.accList();
      const total = L.filter(x => ['courant', 'epargne', 'especes'].includes(x.type) && x.inTotal !== false).reduce((s, x) => s + D.shownBal(x), 0);
      const deb = L.filter(x => x.type === 'carte').map(x => occ.find(o => o.card === x.id)).filter(Boolean);
      return {total: Math.round(total * 100) / 100, deb: Math.round(deb.reduce((s, o) => s + o.amount, 0) * 100) / 100, dates: [...new Set(deb.map(o => o.date))]};""")
    fm = lambda v: ("−" if v < 0 else "") + "{:,.2f}".format(abs(v)).replace(",", " ").replace(".", ",")
    top = norm(pg.inner_text(".asum"))
    check("À la banque aujourd'hui" in top and fm(info["total"]) in top, "en-tête : %r (total %s)" % (top, info["total"]))
    check(len(info["dates"]) == 1 and "Débit des cartes le" in top and fm(info["deb"]) in top, "débit des cartes : %r %s" % (top, info))
    body = pg.inner_text("main")
    for bad in ["Nouveau compte", "Personnes", "Disponible"]:
        check(bad not in body, "« %s » encore sur l'écran Comptes" % bad)
    check(pg.locator('header [aria-label*="Apparence"]').count() == 0, "bouton du thème encore là")
    poches = pg.locator(".apoche").evaluate_all("l => l.map(p => [p.className, p.querySelector('.arow .t1').textContent, [...p.querySelectorAll('.akids .t1')].map(x => x.textContent)])")
    names = [x[1] for x in poches]
    check(names[:2] == ["Courant", "Joint"], "poches : %s" % poches)
    joint = [x for x in poches if x[1] == "Joint"][0]
    check(set(joint[2]) == {"Carte Joint", "Carte Claire"} and all(" p-" in " " + x[0] for x in poches), "cartes du Joint ou couleur : %s" % poches)
    sub = norm(pg.locator(".apoche", has_text="Courant").locator(".arow .t2").first.inner_text())
    check(sub.startswith("Après le prévu, au "), "sous-titre du Courant : %r" % sub)
    tiles = pg.locator(".atile .atn").all_inner_texts()
    check(tiles == ["Livret", "Prêt"] and "Épargne et prêt" in body, "vignettes : %s" % tiles)
    pret = norm(pg.locator(".atile", has_text="Prêt").inner_text())
    check("restant dû" in pret and "−" not in pret.split("\n")[1], "prêt : %r" % pret)
    pg.locator(".apoche", has_text="Joint").locator(".akids .arow", has_text="Carte Claire").click()
    a.wait(500)
    check("Carte Claire" in pg.inner_text("header"), "la carte ne s'ouvre pas")
    a.no_errors("écran Comptes en poches")
    a.close()


@test
def page_compte_mois_par_mois(br, url):
    """v135 (maquette B) : la suite de « À venir » et de « Validées » s'ouvre sur place, un mois à la fois, dans le même ordre ; soldes « puis »
    et fin de mois justes ; « Réduire » referme ; « À valider » à plus de 8 lignes se déplie aussi, échéances en retard comprises."""
    for dark in (False, True):
        a = App(br, url, dark=dark)
        a.import_ic(FICTIF)
        pg, c = a.pg, a.acc_id("Courant")
        a.js("""D.Store.bulk([...Array(10)].map((_, i) => ["put", {k: "tx", id: "tx_old" + i, account: arg, date: D.addDays(D.today(), -40 - i * 5), name: "Ancien " + i, amount: -1, splits: [{cat: null, amount: -1}], st: "pointee"}]));""", c)
        a.js("""D.Store.bulk([...Array(9)].map((_, i) => ["put", {k: "tx", id: "tx_att" + i, account: arg, date: D.addDays(D.today(), -1), name: "Attente " + i, amount: -2, splits: [{cat: null, amount: -2}], st: "saisie"}]));""", c)
        a.js("D.NAV.push({v: 'acc', id: arg});", c); a.wait(600)
        up, val, pend = pg.locator("section.a-up"), pg.locator("section.a-val"), pg.locator("main section", has=pg.locator("h2", has_text="À valider")).last
        read = lambda s: s.evaluate("""s => [...s.querySelectorAll('.row')].map(r => r.innerText.replace(/[\\u202f\\u00a0]/g, ' ').split('\\n').filter(Boolean))""")
        check(pg.locator("main .amore").count() == 0 and "Toutes les opérations" not in pg.inner_text("main"), "les anciens liens sont encore là")
        r0 = read(up); n0 = len(r0)
        mois = []
        for _ in range(3):
            b = up.locator(".amo-n"); lab = b.inner_text(); k = int(lab.split("·")[1]); n = up.locator(".row").count()
            b.click(); a.wait(300)
            check(up.locator(".row").count() == n + k, "%s : %d lignes au lieu de %d" % (lab, up.locator(".row").count(), n + k))
            mois.append(lab)
        r1 = read(up)
        check(r1[:n0] == r0, "le début de la liste a changé : %s / %s" % (r0, r1[:n0]))
        check(mois[0].startswith("Voir décembre") and mois[1].startswith("Voir janvier") and mois[2].startswith("Voir février"), "mois : %s" % mois)
        num = lambda s: round(float(re.sub(r"[^0-9,−-]", "", s).replace("−", "-").replace(",", ".")), 2)
        sol = [(num([x for x in l if "€" in x and "puis" not in x][0]), num([x for x in l if "puis" in x][0])) for l in r1]
        check(all(abs(sol[i - 1][1] + sol[i][0] - sol[i][1]) < .006 for i in range(1, len(sol))), "les « puis » ne se suivent pas : %s" % sol)
        fins = up.locator(".amh span").all_inner_texts()
        dern = up.evaluate("s => [...s.querySelectorAll('.card')].map(c => [...c.querySelectorAll('.row')].pop().innerText)")
        check(len(fins) == len(dern) == 4 and all(num(f) == num(re.search(r"puis (.*€)", d).group(1)) for f, d in zip(fins, dern)), "fins de mois : %s" % fins)
        pg.locator("#app").screenshot(path=os.path.join(OUT, "compte-mois-%s.png" % ("sombre" if dark else "clair")))
        up.locator(".amo-r").click(); a.wait(400)
        check(read(up) == r0 and up.locator(".amo-r").count() == 0, "Réduire ne referme pas")
        check(0 <= up.bounding_box()["y"] + 2 and up.bounding_box()["y"] < 500, "après Réduire, la partie n'est plus à l'écran : %s" % up.bounding_box())
        # validées : vers le passé, les plus récentes d'abord
        n = val.locator(".row").count(); tot = 0
        while val.locator(".amo-n").count():
            val.locator(".amo-n").click(); a.wait(200); tot += 1
            check(tot < 40, "« Voir » sans fin")
        att = a.js("const t = D.today(); return Object.values(D.A().tx).filter(x => x.account === arg && x.st === 'pointee' && x.date <= t).length;", c)
        check(val.locator(".row").count() >= att and tot >= 1 and val.locator(".row").count() > n, "validées : %d lignes, %d attendues" % (val.locator(".row").count(), att))
        txt = val.inner_text(); pos = [txt.index("Ancien %d" % i) for i in range(10)]
        check(pos == sorted(pos), "validées pas des plus récentes aux plus anciennes")
        # à valider
        check(pend.locator(".row").count() == 8, "à valider : %d" % pend.locator(".row").count())
        pend.locator(".amo-n").click(); a.wait(300)
        check(pend.locator(".row").count() == 10 and "Frais bancaires" in pend.inner_text(), "à valider déplié : %d" % pend.locator(".row").count())
        check(pg.evaluate("document.querySelector('#app').scrollWidth <= innerWidth"), "débordement en largeur")
        a.no_errors("page d'un compte, mois par mois")
        a.close()


@test
def page_compte_30_jours(br, url):
    """v143 : page d'un compte, courbe des 30 prochains jours : mêmes montants que Prévisions à la date choisie, passage sous zéro daté et en rouge, point le plus bas sinon, toucher ouvre les Prévisions de ce compte sans changer celui de l'accueil ; ni sur une carte ni sur un prêt."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda s: s.replace("\u202f", " ").replace("\xa0", " ")
    for n in ["Courant", "Joint", "Livret"]:
        r = a.js("const x = D.A().acc[arg], s = D.aheadSer(x), [E, v] = D.accEnd(x); return {n: s.length, d0: s[0][0] === D.today(), at: s.find(p => p[0] === E)?.[1], v};", a.acc_id(n))
        check(r["n"] == 31 and r["d0"], "%s : 30 jours à partir d'aujourd'hui attendus : %s" % (n, r))
        check(r["at"] is None or near(r["at"], r["v"]), "%s : la courbe ne passe pas par le montant de la date choisie : %s" % (n, r))
    # compte neuf : 100 €, −140 € dans 9 jours, +200 € dans 13 jours
    a.js("""const t = D.today(); return D.Store.bulk([['put', {k: 'acc', id: 'ac30', name: 'Test 30', type: 'courant', initial: 100, order: 90, color: '#2F6FED'}],
      ['put', {k: 'tx', id: 't30a', account: 'ac30', date: D.addDays(t, 9), name: 'Gros achat', amount: -140, splits: [{amount: -140, cat: null}], st: 'prevue'}],
      ['put', {k: 'tx', id: 't30b', account: 'ac30', date: D.addDays(t, 13), name: 'Rentrée', amount: 200, splits: [{amount: 200, cat: null}], st: 'prevue'}]]);"""); a.wait(400)
    main0 = a.js("return D.mainAcc();")
    a.js("D.NAV.push({v: 'acc', id: 'ac30'})"); a.wait(600)
    hero = pg.locator("section.acc-hero")
    neg = a.js("return D.aheadNeg(D.aheadSer(D.A().acc.ac30)).map(x => [x.from, x.to]);")
    check(neg == [a.js("return [D.addDays(D.today(), 9), D.addDays(D.today(), 12)];")], "jours sous zéro : %s" % neg)
    txt = norm(hero.inner_text())
    check("Les 30 prochains jours" in txt and "Sous zéro du " in txt and hero.locator(".ah-nl").count() == 1 and "40 €" in norm(hero.locator(".ah-nt").text_content()), "passage sous zéro mal affiché : %r" % txt)
    pg.screenshot(path=os.path.join(OUT, "compte-30-jours-zero.png"))
    # v145 : courbe arrondie, jamais au-delà des soldes des deux jours voisins (pas de faux passage sous zéro)
    ys = a.js("""const p = document.querySelector('.ah-l'), L = p.getTotalLength(), z = +document.querySelector('.ah-0').getAttribute('y1'), x9 = 6 + 8 * (p.ownerSVGElement.viewBox.baseVal.width - 12) / 30;
      let bad = 0; for (let i = 0; i <= 600; i++) { const q = p.getPointAtLength(L * i / 600); if (q.x < x9 && q.y > z) bad++; } return [bad, p.getAttribute('d').includes('C')];""")
    check(ys == [0, True], "courbe arrondie : faux passage sous zéro : %s" % ys)
    a.js("return D.Store.put({...D.A().tx.t30a, amount: -60, splits: [{amount: -60, cat: null}]});"); a.wait(400)
    txt = norm(hero.inner_text())
    check("Au plus bas : 40 € le " in txt and hero.locator(".ah-nl").count() == 0, "point le plus bas : %r" % txt)
    # plusieurs passages, puis sous zéro jusqu'au bout, puis aucun mouvement
    say = lambda vs: a.js("return D.aheadTxt(arg.map((v, i) => [D.addDays('2026-11-11', i), v]));", vs)
    check(norm(say([10, -5, 10, -5, -5, 10])) == "Sous zéro 3 jours, d'abord le 12 nov.", "plusieurs passages : %s" % say([10, -5, 10, -5, -5, 10]))
    check(norm(say([10, 10, -5, -5])) == "Sous zéro à partir du 13 nov.", "sous zéro jusqu'au bout : %s" % say([10, 10, -5, -5]))
    check(norm(say([-5, -5, 10])) == "Sous zéro jusqu'au 12 nov.", "déjà sous zéro : %s" % say([-5, -5, 10]))
    check(say([10, 10, 10]).startswith("Aucun mouvement"), "aucun mouvement : %s" % say([10, 10, 10]))
    # toucher la courbe : Prévisions de ce compte, retour possible, accueil inchangé
    hero.locator(".ah-b").click(); a.wait(600)
    check("Prévisions" in pg.inner_text("main") and "Test 30" in pg.inner_text("header"), "Prévisions du compte non ouvertes : %s" % pg.inner_text("header"))
    pg.locator('header [aria-label="Retour"]').click(); a.wait(500)
    check(pg.locator("section.acc-hero .ah-b").count() == 1 and a.js("return D.mainAcc();") == main0, "retour, ou compte de l'accueil changé")
    for n in ["Carte Joint", "Prêt"]:
        a.js("D.NAV.push({v: 'acc', id: arg})", a.acc_id(n)); a.wait(500)
        check(pg.locator("section.acc-hero .ah-b").count() == 0, "courbe affichée sur %s" % n)
    a.no_errors("courbe des 30 jours")
    a.close()


@test
def mode_sombre_noir(br, url):
    """v144 : mode sombre en noir profond (fond, saisie, barre d'état du téléphone), cartes en gris neutre ; mode clair inchangé."""
    a = App(br, url, dark=True)
    col = lambda v: a.js("return getComputedStyle(document.documentElement).getPropertyValue(arg).trim();", v).upper()
    check(col("--bg") == "#000000" and a.js("return getComputedStyle(document.body).backgroundColor;") == "rgb(0, 0, 0)", "fond sombre : %s" % col("--bg"))
    c = col("--card")
    check(c != "#000000" and abs(int(c[1:3], 16) - int(c[5:7], 16)) <= 4, "carte sombre ni visible ni neutre : %s" % c)
    metas = a.js("return [...document.querySelectorAll('meta[name=theme-color]')].map(m => m.content.toUpperCase());")
    check(metas == ["#FFFFFF", "#000000"], "barre d'état : %s" % metas)
    a.pg.emulate_media(color_scheme="light")
    a.wait(300)
    check(col("--bg") == "#FFFFFF" and col("--card") == "#F5F5F8", "mode clair changé : %s, %s" % (col("--bg"), col("--card")))
    a.close()


@test
def page_compte(br, url):
    """v81 (maquette A « tout sur une page ») : en-tête à la couleur du compte ; À valider, À venir (avec « puis »), Validées ; la loupe ouvre la liste complète ; carte : débit et cycle dans l'en-tête ; joint : partage au prorata ; le + du bas saisit sur le compte ouvert."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda s: s.replace("\u202f", " ").replace("\xa0", " ")
    cour = a.acc_id("Courant")
    a.js("D.NAV.push({v: 'acc', id: arg});", cour)
    a.wait(600)
    check(pg.locator(".seg", has_text="Tableau de bord").count() == 0, "les onglets sont encore là")
    hero = pg.locator("section.acc-hero")
    check(" p-" in " " + hero.get_attribute("class") and "Solde validé" in hero.inner_text() and "Il te restera" in norm(hero.inner_text()), "en-tête : %r" % hero.inner_text())
    heads = pg.locator("main .sec-h h2").all_inner_texts()
    check(heads[:3] == ["À valider", "À venir", "Validées"], "sections : %s" % heads)
    up = pg.locator("main section", has=pg.locator("h2", has_text="À venir")).locator(".row")
    check(up.count() > 0 and "puis" in up.first.inner_text(), "À venir sans « puis » : %s" % (up.first.inner_text() if up.count() else None))
    pg.click('[aria-label="Rechercher dans les opérations"]')
    a.wait(400)
    check(pg.locator('main input[type=search]').count() == 1 and pg.locator('[aria-label="Filtres et tri"]').count() == 1, "la loupe n'ouvre pas la liste complète")
    pg.click('[aria-label="Rechercher dans les opérations"]')
    a.wait(400)
    check(pg.locator('main input[type=search]').count() == 0 and pg.locator("main .sec-h h2", has_text="À valider").count() == 1, "la loupe ne ramène pas la vue d'ensemble")
    # carte : un achat d'hier à valider, débit et cycle dans l'en-tête
    c = a.acc_id("Carte Joint")
    a.js("D.Store.put({k: 'tx', id: 'tx_pc1', account: arg, date: D.addDays(D.today(), -1), name: 'Achat d\\'hier', amount: -9.5, splits: [{amount: -9.5, cat: null}], st: 'saisie'});", c)
    a.js("D.NAV.push({v: 'acc', id: arg});", c)
    a.wait(600)
    h = norm(pg.locator("section.acc-hero").inner_text())
    check("Solde validé" in h and "Débit le" in h and "Cycle du" in h and "à valider" in h, "en-tête de la carte : %r" % h)
    pend = pg.locator("main section", has=pg.locator("h2", has_text="À valider")).locator(".row", has_text="Achat d'hier")
    check(pend.count() == 1 and "puis" in pend.inner_text(), "achat à valider absent")
    # joint : partage au prorata sous l'en-tête
    a.js("D.NAV.push({v: 'acc', id: arg});", a.acc_id("Joint"))
    a.wait(600)
    check("Partage au prorata" in pg.inner_text("main"), "carte du partage absente sur le joint")
    # le + du bas saisit sur le compte ouvert
    liv = a.acc_id("Livret")
    a.js("D.NAV.push({v: 'acc', id: arg});", liv)
    a.wait(600)
    qk_open(a)
    qk_type(a, "Essai 5")
    on = pg.locator('.wiz .qk-tok[data-k="acc"]')
    nm = a.js("return D.A().acc[arg].name;", liv)
    check(on.count() == 1 and on.inner_text().strip() == nm, "le + ne propose pas le compte ouvert : %s (attendu %s)" % (on.all_inner_texts(), nm))
    a.no_errors("page d'un compte")
    a.close()


@test
def budgets_poches(br, url):
    """v85 (maquette C) : une poche par compte à sa couleur, ce qui reste en tête ; montant habituel quand celui du mois est ajusté ; budget à venir avec son montant ; « ··· » pour réorganiser, supprimer, budgets masqués."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    cour = a.acc_id("Courant")
    lid = a.js("return Object.values(D.A().bud).find(l => D.A().cat[l.cat]?.name === 'Loisirs').id;")
    k0 = a.js("return D.today().slice(0, 8) + '01';")
    a.js("const l = D.A().bud[arg[0]]; return D.Store.put({...l, ov: {...(l.ov || {}), [arg[1]]: 12}});", [lid, k0]); a.wait(300)
    a.js("""return D.Store.bulk([['put', {k: 'cat', id: 'cat_t_po', name: 'Sorties test', type: 'dep', parent: null}],
      ['put', {k: 'bdg', id: 'bdg_t_po', name: 'Sorties', accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 40}],
      ['put', {k: 'bud', id: 'bud_t_po', budget: 'bdg_t_po', cat: 'cat_t_po', amount: 300, income: false, start: (([y, m]) => (m === 12 ? y + 1 : y) + '-' + String(m === 12 ? 1 : m + 1).padStart(2, '0') + '-01')(D.today().split('-').map(Number)), end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}]]);""", cour); a.wait(300)
    a.js("D.NAV.tab('budgets')"); a.wait(700)
    pk = pg.locator("main .bpoche")
    check(pk.count() >= 2, "poches : %d" % pk.count())
    classes = pk.evaluate_all("els => els.map(e => e.className)")
    check(all(" p-" in c for c in classes), "poche sans couleur : %s" % classes)
    heads = [norm(x) for x in pg.locator("main .bpoche .bp-head").all_inner_texts()]
    check(any("Il reste" in h or "Dépassé" in h or "Dès le" in h for h in heads), "en-têtes de poche : %s" % heads)
    lo = pg.locator("main .bprow", has_text="Loisirs")
    habit = a.js("return Math.round(D.baseAmt({...D.A().bud[arg], ov: {}}, '2099-01-01'));", lid)
    check(lo.count() == 1 and ("%d € par mois" % habit) in norm(lo.inner_text()).replace("\u202f", " ") and "sur 12 €" in norm(lo.inner_text()), "montant habituel absent : %s" % (norm(lo.inner_text()) if lo.count() else None))
    so = pg.locator("main .bprow", has_text="Sorties")
    check(so.count() == 1 and "300 €" in norm(so.inner_text()) and "par mois" in so.inner_text() and "dès le " in so.inner_text(), "budget à venir : %s" % (norm(so.inner_text()) if so.count() else None))
    check(pg.locator('main [aria-label="Supprimer des budgets"]').count() == 0, "la corbeille est encore dans l'en-tête")
    pg.locator('[aria-label="Plus d\'actions"]').click(); a.wait(400)
    items = pg.locator(".sheet .row .t1").all_inner_texts()
    check("Réorganiser" in items and "Supprimer des budgets" in items, "menu « ··· » : %s" % items)
    pg.locator(".sheet .row", has_text="Supprimer des budgets").click(); a.wait(500)
    check(pg.locator("main .btn.danger", has_text="Supprimer").count() > 0, "mode suppression absent")
    pg.locator('[aria-label="Terminer"]').click(); a.wait(400)
    check(pg.locator("main .bpoche").count() >= 2, "retour aux poches")
    pg.locator("main .bprow", has_text="Loisirs").click(); a.wait(600)
    check("Réglages" in a.body(), "la ligne n'ouvre pas le budget")
    a.no_errors("budgets en poches")
    a.close()


@test
def echeance_fiche(br, url):
    """v87 (maquette A) : la fiche d'une échéance (compte, catégorie à choisir d'un geste, coût par an, jusqu'à quand, prochaines dates, « Sauter le … ») ; le formulaire rangé (Quand, Jusqu'à quand, Plus de réglages)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    cour = a.acc_id("Courant")
    nxt = a.js("return D.addDays(D.today(), 6);")
    a.js("D.Store.put({k: 'sch', id: 'sch_t_fi', account: arg[0], name: 'Abonnement test', amount: -10, splits: [{amount: -10, cat: null}], freq: {n: 1, u: 'm'}, next: arg[1], anchor: Number(arg[1].slice(8)), pay: 'prelevement', offM: [((Number(arg[1].slice(5, 7)) + 1) % 12) + 1]});", [cour, nxt]); a.wait(300)
    a.js("D.SHEET.open({type: 'schDetail', id: 'sch_t_fi'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    txt = norm(sh.inner_text())
    check("sans catégorie" in txt and "Par an" in txt and "110,00 €" in txt and "11 prélèvements" in txt and "sans fin" in txt, "fiche : %r" % txt[:400])
    check(", sauf en " in txt and "prélèvement" in txt, "rythme ou mode de paiement absents : %r" % txt[:200])
    check(sh.locator("button", has_text="Sauter le ").count() == 1 and sh.locator("button", has_text="Suspendre").count() == 1, "boutons « Sauter le … » / « Suspendre » absents")
    check(sh.locator(".sdn").count() == 3, "trois prochaines dates : %d" % sh.locator(".sdn").count())
    sh.locator(".sd-pick").click(); a.wait(300)
    btn = sh.locator(".fpgrid .catbtn").nth(1)
    cname = btn.inner_text().strip()
    btn.click(); a.wait(400)
    got = a.js("return D.A().sch.sch_t_fi.splits[0].cat;")
    check(got and a.js("return D.A().cat[arg].name;", got) in cname, "catégorie non enregistrée depuis la fiche : %s / %r" % (got, cname))
    a.no_errors("fiche d'une échéance")
    sh.locator(".sheet-h button, header button", has_text="Modifier").first.click() if sh.locator(".sheet-h button, header button", has_text="Modifier").count() else pg.locator(".sheet button", has_text="Modifier").first.click()
    a.wait(600)
    f = pg.locator(".sheet").last
    ftxt = f.inner_text()
    check("Quand" in ftxt and "Jusqu'à quand" in ftxt and "Plus de réglages" in ftxt and "Passer automatiquement" not in ftxt, "formulaire rangé : %r" % ftxt[:500])
    check(f.locator('.fchips button[aria-pressed="true"]', has_text="Chaque mois").count() == 1 and f.locator('.fchips button[aria-pressed="true"]', has_text="Sans fin").count() == 1, "rythme ou fin non choisis")
    f.locator(".fchips button", has_text="Un nombre de fois").click(); a.wait(200)
    f.locator("#op-left").fill("3")
    f.locator(".fchips button", has_text="Tous les 2 mois").click(); a.wait(200)
    pg.locator('.sheet button:has-text("Enregistrer")').last.click(); a.wait(500)
    s = a.js("return D.A().sch.sch_t_fi;")
    check(s["left"] == 3 and s["freq"] == {"n": 2, "u": "m"}, "échéance enregistrée : left %s, freq %s" % (s.get("left"), s.get("freq")))
    a.no_errors("formulaire rangé")
    a.close()


@test
def accueil_retouches(br, url):
    """v84 (maquette A) : pastille du compte à sa couleur ; budget pas encore commencé avec son montant. v124 : plus de liste d'opérations, budgets en grille."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    cour = a.acc_id("Courant")
    a.js("""return D.Store.bulk([['put', {k: 'cat', id: 'cat_t_acc', name: 'Sorties test', type: 'dep', parent: null}],
      ['put', {k: 'bdg', id: 'bdg_t_acc', name: 'Sorties', accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 40}],
      ['put', {k: 'bud', id: 'bud_t_acc', budget: 'bdg_t_acc', cat: 'cat_t_acc', amount: 300, income: false, start: (([y, m]) => (m === 12 ? y + 1 : y) + '-' + String(m === 12 ? 1 : m + 1).padStart(2, '0') + '-01')(D.today().split('-').map(Number)), end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}]]);""", cour); a.wait(300)
    a.js("D.NAV.tab('comptes')"); a.wait(400)
    a.pick("Courant")
    check(" p-" in pg.locator("main .hbig").get_attribute("class"), "grand cercle sans la couleur du compte")  # v140 : plus de menu sur l'accueil
    soon = pg.locator(".bpill", has_text="Sorties")
    check(soon.count() == 1 and "300" in soon.inner_text() and "à partir du" in soon.inner_text(), "budget à venir sans montant : %s" % (soon.inner_text() if soon.count() else None))
    check(pg.locator(".dops").count() == 0, "liste d'opérations encore sur l'accueil (v124)")
    grid = pg.locator("main .bgrid2")
    check(grid.count() == 1 and pg.locator("main .hscroll .bpill").count() == 0, "budgets de l'accueil pas en grille")
    a.no_errors("accueil retouches")
    a.close()


@test
def echeancier_jour_par_jour(br, url):
    """v82 (maquette A) : en haut rentrées, sorties et ce qu'il reste ; mensuelles rangées par jour du mois ; « Calculé par Pécule » avec date et montant ; pastille du compte à sa couleur."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda s: s.replace("\u202f", " ").replace("\xa0", " ")
    num = lambda s: float(norm(s).replace(" ", "").replace("€", "").replace("−", "-").replace("+", "").replace(",", "."))
    a.js("D.NAV.tab('echeancier')"); a.wait(400)
    a.pick("Courant")
    pill = pg.locator('main [aria-label^="Changer de compte"]')
    check("tinted p-" in pill.get_attribute("class"), "pastille du compte sans sa couleur : %s" % pill.get_attribute("class"))
    vals = pg.locator(".schsum .v").all_inner_texts()
    check(len(vals) == 3 and "Il reste" in pg.inner_text(".schsum"), "résumé : %s" % vals)
    check(abs(num(vals[0]) + num(vals[1]) - num(vals[2])) < 0.011, "il reste ≠ rentrées + sorties : %s" % vals)
    heads = pg.locator("main .dash-r .sec-h h2").all_inner_texts()
    check(heads and all(h.startswith("Le ") or h in ("Une fois par an", "Autres rythmes", "Suspendues ou terminées") for h in heads), "sections : %s" % heads)
    days = [h for h in heads if h.startswith("Le ")]
    nums = [1 if h == "Le 1er du mois" else int(h[3:]) for h in days]
    check(nums == sorted(nums) and len(set(nums)) == len(nums), "jours dans le désordre : %s" % days)
    first = pg.locator("main .dash-r > div").first.locator(".row .dcirc").first.inner_text().strip()
    check(first == ("1er" if nums[0] == 1 else str(nums[0])), "jour dans le rond : %r" % first)
    calc = pg.locator(".sch-auto .row", has_text="Débit Carte Perso")
    check(calc.count() == 1 and "le " in calc.inner_text() and "€" in calc.inner_text(), "débit de la carte sans date ni montant : %s" % (calc.inner_text() if calc.count() else None))
    a.pick("Joint")
    loan = pg.locator(".sch-auto button.row", has_text="Échéance Prêt")
    check(loan.count() == 1 and "€" in loan.inner_text(), "mensualité du prêt absente de « Calculé par Pécule »")
    a.no_errors("échéancier jour par jour")
    a.close()


@test
def analyses_questions(br, url):
    """v83 (maquette C) : Analyses en questions ; mis de côté = rentrées − dépenses ; « Ranger maintenant » range une dépense sans catégorie en un geste ; Soldes retiré."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    norm = lambda s: s.replace("\u202f", " ").replace("\xa0", " ")
    num = lambda s: float(norm(s).replace(" ", "").replace("€", "").replace("−", "-").replace("+", "").replace(",", "."))
    c = a.acc_id("Courant")
    a.js("D.Store.put({k: 'tx', id: 'tx_rg1', account: arg, date: '2026-11-09', name: 'Boulangerie Paul', amount: -12.4, splits: [{amount: -12.4, cat: null}], st: 'saisie'});", c)
    divers = a.js("return Object.values(D.A().cat).find(x => x.name === 'Divers').id;")
    a.js("D.Store.put({k: 'tx', id: 'tx_rg0', account: arg[0], date: '2026-10-20', name: 'Boulangerie Paul', amount: -8, splits: [{amount: -8, cat: arg[1]}], st: 'pointee'});", [c, divers])
    a.wait(300)
    pg.evaluate("location.hash = '#analyses'")
    a.wait(700)
    heads = pg.locator("main .rq-t").all_inner_texts()
    check(heads[:2] == ["Combien as-tu mis de côté en novembre ?", "Où part ton argent ?"] and "Qu'est-ce qui reste à ranger ?" in heads and "Qu'est-ce qui change ?" in heads and "Et les mois à venir ?" in heads, "questions : %s" % heads)
    check(pg.locator(".seg", has_text="Soldes").count() == 0 and "Soldes" not in pg.inner_text("main"), "l'onglet Soldes est encore là")
    s1 = norm(pg.locator("main .rq").first.inner_text())
    m = a.js("const p = D.repPlanned('2026-11'); return [p.inc, p.exp, Math.round((p.inc - p.exp) * 100) / 100];")
    check(abs(num(pg.locator(".rq-big").inner_text()) - m[2]) < 0.011 and "prévu compris" in s1, "mis de côté : %s / %r" % (m, s1))
    for lbl in ["Bilan du mois", "Mes rapports"]:  # v111 : « Et si… ? » (Simuler) retiré
        check(pg.locator("main button.row", has_text=lbl).count() == 1, "lien « %s » absent" % lbl)
    pg.locator("button", has_text="Ranger maintenant").click()
    a.wait(500)
    it = pg.locator(".rgr-it", has_text="Boulangerie Paul")
    check(it.count() == 1, "dépense sans catégorie absente de « À ranger »")
    chip = it.locator(".chip", has_text="Divers")
    check(chip.count() == 1, "catégorie proposée absente : %r" % it.inner_text())
    chip.click()
    a.wait(400)
    check(a.js("return D.A().tx.tx_rg1.splits[0].cat;") == divers, "catégorie non enregistrée")
    check("Divers" in pg.locator(".rgr-it", has_text="Boulangerie Paul").inner_text() and pg.locator(".rgr-it.ok").count() >= 1, "ligne non passée en rangée")
    a.js("D.NAV.pop();"); a.wait(300)
    a.js("D.NAV.push({v: 'repCats'});"); a.wait(400)
    check(pg.locator(".seg button", has_text="Revenus").count() == 1 and "⇄" not in pg.inner_text("main"), "« Dépenses / Revenus » pas en clair")
    a.js("D.NAV.push({v: 'repMonths'});"); a.wait(400)
    rows = pg.locator("main .card .row .t1").all_inner_texts()
    check(rows and all(("2026" in r) for r in rows) and not any(r.lower().startswith(("juin", "juillet", "août")) for r in rows) and not any("en Cours" in r for r in rows), "mois après mois : %s" % rows)
    a.no_errors("analyses en questions")
    a.close()


@test
def budgets_enveloppe(br, url):
    """Budgets façon enveloppe : ce qui reste en premier ; le montant se change d'un geste (ce mois-ci seulement, à partir de ce mois, à partir du mois prochain)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    a.js("D.Store.put({...D.A().set.set_main, start: '2026-09-01'});")
    pg.evaluate("location.hash = '#budgets'")
    a.wait(800)
    body = a.body()
    check("Il reste ce mois-ci" in body and "il reste" in body, "liste des budgets : %s" % body[:300])
    a.no_errors("liste des budgets")
    lid = a.js("return Object.values(D.A().bud).find(l => D.A().cat[l.cat]?.name === 'Loisirs').id;")
    amt = lambda d: a.js("return D.baseAmt(D.A().bud[arg[0]], arg[1]);", [lid, d])
    habit = a.js("return D.baseAmt({...D.A().bud[arg], ov: {}}, '2026-11-01');", lid)
    oct0 = amt("2026-10-01")

    def sheet(val, mode):
        pg.locator(".sheet #am-v").fill(str(val))
        pg.locator(".sheet [role=radio]", has_text=mode).click()
        pg.locator(".sheet .btn.pri", has_text="Enregistrer").click()
        a.wait(500)

    # v85 : la ligne du budget ouvre son écran ; la ligne « Montant » ouvre la fenêtre du montant
    pg.locator('.bprow', has_text="Loisirs").click()
    a.wait(600)
    check("Dépenses de novembre" in a.body() and "Réglages" in a.body(), "écran du budget : %s" % a.body()[:300])
    a.no_errors("écran du budget")
    pg.locator(".benv-mrow").click()
    a.wait(400)
    check("À partir de quand ?" in a.body(), "fenêtre du montant absente")
    a.no_errors("fenêtre du montant")
    sheet(250, "Ce mois-ci seulement")
    check(near(amt("2026-11-01"), 250) and near(amt("2026-12-01"), habit) and near(amt("2026-10-01"), oct0), "ce mois-ci seulement : nov. %s, déc. %s (attendu 250 puis %s)" % (amt("2026-11-01"), amt("2026-12-01"), habit))
    pg.locator(".benv-mrow").click()
    a.wait(400)
    check("Revenir à %d" % round(habit) in a.body().replace("\u202f", " ").replace("\xa0", " "), "bouton « Revenir » absent alors que novembre est ajusté")
    sheet(220, "À partir de ce mois")
    check(near(amt("2026-11-01"), 220) and near(amt("2027-01-01"), 220) and near(amt("2026-10-01"), oct0), "à partir de ce mois : oct. %s, nov. %s, janv. %s" % (amt("2026-10-01"), amt("2026-11-01"), amt("2027-01-01")))
    pg.locator(".benv-mrow").click()
    a.wait(400)
    sheet(300, "À partir du mois prochain")
    check(near(amt("2026-11-01"), 220) and near(amt("2026-12-01"), 300) and near(amt("2027-03-01"), 300) and near(amt("2026-10-01"), oct0), "à partir du mois prochain : nov. %s, déc. %s" % (amt("2026-11-01"), amt("2026-12-01")))
    # même montant que d'habitude, une seule fois : pas d'ajustement inutile
    pg.locator(".benv-mrow").click()
    a.wait(400)
    sheet(220, "Ce mois-ci seulement")
    check(a.js("return D.A().bud[arg].ov?.['2026-11-01'] == null;", lid), "ajustement inutile gardé")
    # historique : une barre par mois depuis septembre ; toucher octobre affiche octobre
    check(pg.locator(".hb").count() == 3, "barres : %d au lieu de 3" % pg.locator(".hb").count())
    pg.locator('.hb[aria-label^="Octobre"]').click()
    a.wait(400)
    check("Octobre · " in a.body() and "Dépenses d'octobre" in a.body(), "toucher octobre : %s" % a.body()[:200])
    pg.locator("text=Revenir à ce mois-ci").click()
    a.wait(300)
    check("Novembre · " in a.body(), "retour à novembre")
    # réglages du budget (v142) : ce que devient le reste
    pg.locator("main .prow", has_text="Réglages du budget").click()
    a.wait(500)
    pg.locator("main .bq", has_text="Et s'il en reste").click()
    a.wait(400)
    pg.locator(".sheet [role=radio]", has_text="Gardé pour le mois suivant").click()
    a.wait(400)
    check(a.js("return !!D.A().bud[arg].carry;", lid), "report non activé")
    a.no_errors("réglages du budget")
    a.js("D.NAV.pop();")
    a.wait(300)
    a.js("D.NAV.pop();")
    a.wait(300)
    # budget à plusieurs catégories : une ligne par catégorie, chacune avec son montant
    bid = a.js("return D.A().bud[arg].budget;", lid)
    a.js("D.Store.put({k: 'bud', id: 'bud_t2', budget: arg, cat: '__other__', amount: 50, income: false, carry: false, start: '2026-11-01', end: null, dur: {n: 1, u: 'm'}, hist: []});", bid)
    a.wait(400)
    pg.locator('.bprow', has_text="Loisirs").click()
    a.wait(500)
    check(pg.locator(".benv-li").count() == 2 and "Catégories" in a.body(), "budget à 2 catégories : %d lignes" % pg.locator(".benv-li").count())
    pg.locator('.benv-amt[aria-label*="autres catégories"]').click()
    a.wait(400)
    sheet(80, "À partir de ce mois")
    check(near(a.js("return D.baseAmt(D.A().bud.bud_t2, '2026-12-01');"), 80), "montant de la 2e catégorie")
    a.no_errors("budget à plusieurs catégories")
    a.js("D.NAV.pop();")
    a.wait(300)
    # autre mois : décembre
    pg.locator('input[type=month]').evaluate("(e) => { e.value = '2026-12'; e.dispatchEvent(new Event('input', {bubbles: true})); }")
    a.wait(500)
    check("À dépenser en décembre" in a.body(), "mois de décembre : %s" % a.body()[:200])
    a.no_errors("budgets en décembre")
    a.close()


@test
def budgets_report(br, url):
    """Report du reste : rien n'est reporté depuis les mois d'avant Pécule (dépenses restées dans iCompta) ; un dépassement du mois en cours se reporte."""
    a = App(br, url)
    a.import_ic(FICTIF)
    lid = a.js("return Object.values(D.A().bud).find(l => D.A().cat[l.cat]?.name === 'Courses').id;")
    nov0 = a.js("return D.lineBudget(D.A().bud[arg], '2026-11-01');", lid)
    a.js("D.Store.put({...D.A().bud[arg], carry: true});", lid)
    a.wait(400)
    nov1 = a.js("return D.lineBudget(D.A().bud[arg], '2026-11-01');", lid)
    check(near(nov1, nov0), "novembre gonflé par le report des mois d'avant Pécule : %s au lieu de %s" % (nov1, nov0))
    rest = a.js("return D.lineBudget(D.A().bud[arg], '2026-11-01') - D.lineActual(D.A().bud[arg], '2026-11-01', '2026-11-30');", lid)
    dec = a.js("return D.lineBudget(D.A().bud[arg], '2026-12-01');", lid)
    check(near(dec, 600 + min(0, rest)), "décembre : %s (attendu %s : novembre pas fini, seul un dépassement se reporte)" % (dec, 600 + min(0, rest)))
    a.no_errors("report des budgets")
    a.close()


@test
def budgets_suivent_les_saisies(br, url):
    """Une dépense par carte consomme le budget de sa catégorie ; changer la catégorie d'une opération change de budget (rattachement périmé ignoré)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    d0, l0 = rest(a, "Divers"), rest(a, "Loisirs")
    wizard(a, "Dépense", "20", cat="Divers", acc="Carte Perso")
    check(near(rest(a, "Divers"), d0 - 20), "dépense par carte (Divers) : reste %s → %s (attendu −20)" % (d0, rest(a, "Divers")))
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Concert');")
    check(t and t["splits"][0].get("bdg"), "« Concert » importé sans rattachement de budget : %s" % t)
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]});", t["id"])
    a.wait(500)
    a.pg.locator(".sheet").get_by_text("Loisirs", exact=False).first.click()
    a.wait(300)
    a.pg.locator('.sheet .catbtn:has-text("Divers")').first.click()
    a.wait(300)
    a.pg.locator('.sheet button:has-text("Enregistrer")').first.click()
    a.wait(600)
    check(near(rest(a, "Divers"), d0 - 20 - 45) and near(rest(a, "Loisirs"), l0 + 45), "changement de catégorie Loisirs → Divers : Divers %s, Loisirs %s" % (rest(a, "Divers"), rest(a, "Loisirs")))
    # données anciennes : un rattachement périmé déjà enregistré est ignoré
    a.js("const t = D.A().tx[arg]; D.Store.put({...t, splits: [{...t.splits[0], bdg: Object.values(D.A().bdg).find(b => b.name === 'Loisirs').id}]});", t["id"])
    a.wait(300)
    check(near(rest(a, "Divers"), d0 - 20 - 45), "rattachement périmé à Loisirs : Divers %s" % rest(a, "Divers"))
    a.no_errors("budgets")
    a.close()


@test
def valider_echeance(br, url):
    """Valider une échéance à venir (loyer du 5 déc.) : elle devient une opération, l'échéancier passe à janvier, les soldes projetés ne bougent pas."""
    a = App(br, url)
    a.import_ic(FICTIF)
    p0 = a.projected(DATES)
    a.pick("Joint")
    a.js("D.NAV.push({v: 'acc', id: D.mainAcc()});"); a.wait(500)  # v124 : les opérations sont sur la page du compte (liste complète par la loupe)
    a.pg.click('[aria-label="Rechercher dans les opérations"]'); a.wait(600)
    row = a.pg.locator("main .row").filter(has_text="Loyer").filter(has_text="prévue").last  # liste du plus récent au plus ancien : la dernière est le 5 déc.
    row.locator("[aria-label=\"Valider l'échéance\"]").click()
    a.wait(800)
    if a.pg.locator(".sheet").count():
        a.pg.locator('.sheet button:has-text("Enregistrer"), .sheet button:has-text("Valider")').first.click()
        a.wait(800)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Loyer' && t.date === '2026-12-05');")
    check(t and near(t["amount"], -1200), "opération du loyer de décembre non créée : %s" % t)
    nxt = a.js("return Object.values(D.A().sch).find(s => s.name === 'Loyer').next;")
    check(nxt == "2027-01-05", "échéancier du loyer : prochaine date %s (attendu 2027-01-05)" % nxt)
    p1 = a.projected(DATES)
    check(p1 == p0, "soldes projetés modifiés par la validation : %s" % {k: (p0[k], p1[k]) for k in p0 if p0[k] != p1.get(k)})
    a.no_errors("valider échéance")
    a.close()


@test
def echeance_modifiee(br, url):
    """Modifier le montant d'une échéance : les prévisions suivent."""
    a = App(br, url)
    a.import_ic(FICTIF)
    s = a.js("return Object.values(D.A().sch).find(s => s.name === 'Loyer');")
    p0 = a.projected(["2027-01-31"])["Joint"][0]
    a.js("const s = {...D.A().sch[arg]}; s.amount = -1300; s.splits = [{...s.splits[0], amount: -1300}]; D.Store.put(s);", s["id"])
    a.wait(400)
    p1 = a.projected(["2027-01-31"])["Joint"][0]
    check(near(p1, p0 - 200), "Joint fin janv. : %s → %s (attendu −200, 2 loyers)" % (p0, p1))
    a.no_errors("échéance")
    a.close()


def real_docs(a):
    """Ta vraie gestion telle qu'enregistrée sur l'appareil, sans les scénarios (ni les copies mensuelles, faites au démarrage)."""
    return a.pg.evaluate("""() => JSON.stringify(JSON.parse(localStorage.getItem('pecule-local') || '[]').filter(d => d.k !== 'sim' && d.k !== 'bak').sort((x, y) => (x.k + x.id).localeCompare(y.k + y.id)))""")


CUTJS = """() => { const out = [...document.querySelectorAll('main button, main span, main b, main label, main div, .sheet button, .sheet span, .sheet b, .sheet label, .sheet div')].filter(e => e.offsetParent && e.textContent.trim() && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1)).map(e => e.textContent.trim().slice(0, 30)); return out; }"""


def sim_expand(a):
    """Déplie la liste des hypothèses (Les N › / Détails ›) si elle est repliée."""
    loc = a.pg.locator('main button.link:has-text("Les "), main button.link:has-text("Détails")')
    if loc.count():
        loc.first.click(); a.wait(300)


@test
def supplement_prorata(br, url):
    """v115 : supplément mensuel sur un budget au prorata, payé par l'autre personne seulement : budget +100, sa part +100 chaque mois,
    ma part inchangée ; partagé au prorata : les deux parts augmentent ; Supprimer remet tout comme avant."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    pg.set_viewport_size({"width": 320, "height": 760})
    cour = a.acc_id("Courant")
    a.js("D.NAV.push({v: 'joint'});"); a.wait(400)
    pg.click('main button:has-text("Configurer")'); a.wait(400)
    sh = pg.locator(".sheet")
    sh.locator("#pr-f").select_option(cour); sh.locator("#pr-n").fill("Claire"); sh.locator("#pr-m").fill("3000"); sh.locator("#pr-p").fill("2000")
    sh.locator('button:has-text("Enregistrer")').last.click(); a.wait(500)
    lid = a.js("const A = D.A(), l = Object.values(A.bud).find(x => A.bdg[x.budget].name === 'Courses'); D.Store.put({...l, prorata: true}); return l.id;"); a.wait(800)
    k = a.js("return D.ymAdd ? D.ymAdd(D.today().slice(0, 7), 1) : null;") or a.js("const d = new Date(D.today()); d.setDate(1); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 7);")
    real = lambda: a.js("const x = D.prMonth(arg); return [x.mine, x.hers, x.herX];", k)
    m0, h0, _ = real()
    b0 = a.js("const l = D.A().bud[arg]; return D.lineBudget(l, arg2 + '-01');".replace("arg2", "'" + k + "'"), lid)
    real0 = real_docs(a)
    a.js("D.NAV.push({v: 'line', id: arg});", lid); a.wait(700)
    check(pg.locator("button.supadd").count() == 1, "« Ajouter un supplément » doit apparaître sur un budget au prorata")
    pg.click("button.supadd"); a.wait(400)
    pg.fill("#sp-a", "100"); a.wait(200)
    check("La part de Claire (prorata) augmente de" in pg.locator("#sp-i").inner_text(), "résumé « payé par Claire » attendu")
    cut = [c for c in pg.evaluate(CUTJS) if c in ("Au prorata", "Claire", "Moi", "Sans fin", "Un mois précis")]
    check(not cut, "texte coupé : %s" % cut)
    pg.locator(".sheet button.btn.pri").click(); a.wait(1000)
    m1, h1, hx = real()
    check(abs(m1 - m0) < .01 and abs(h1 - h0 - 100) < .01 and abs(hx - 100) < .01, "le mois suivant : ma part %s→%s, sa part %s→%s" % (m0, m1, h0, h1))
    b1 = a.js("const l = D.A().bud[arg]; return D.lineBudget(l, '%s-01');" % k, lid)
    check(abs(b1 - b0 - 100) < .01, "budget du mois suivant : %s → %s" % (b0, b1))
    her = a.js("const s = D.A().sch[D.PR_IDS.her], d = Object.values(s.ov || {}).find(o => o.date.startsWith(arg)); return d ? d.amount : s.next.startsWith(arg) ? s.amount : null;", k)
    check(her is not None and abs(her - h1) < .01, "la ligne prorata de Claire doit valoir %s (%s)" % (h1, her))
    body = a.body()
    check("Payé par Claire" in body and "Partage du Joint" in body and "de supplément" in body, "carte « Suppléments » attendue")
    # au prorata : les deux parts augmentent
    pg.click('.supcard button.row:has-text("Payé par Claire")'); a.wait(400)
    pg.click('.sheet button:has-text("Au prorata")'); a.wait(200)
    pg.locator(".sheet button.btn.pri").click(); a.wait(1000)
    m2, h2, hx2 = real()
    check(m2 > m0 + 1 and h2 > h0 + 1 and abs(m2 + h2 - m0 - h0 - 100) < .02 and hx2 == 0, "au prorata : parts %s / %s (avant %s / %s)" % (m2, h2, m0, h0))
    # supprimer
    pg.click('.supcard button.row:has-text("Partagé au prorata")'); a.wait(400)
    pg.click('.sheet button.btn.danger:has-text("Supprimer")'); a.wait(1000)
    m3, h3, _ = real()
    check(abs(m3 - m0) < .01 and abs(h3 - h0) < .01, "après suppression, parts revenues à %s / %s (%s / %s)" % (m0, h0, m3, h3))
    a.no_errors("supplément prorata")
    a.close()


@test
def vacances_scolaires(br, url):
    """v114 : une enveloppe datée suit les vacances scolaires (zone C) : la fiche « Date de dépense » propose les vacances et le jour,
    la date de chaque année vient du calendrier (dernier jour = veille de la reprise), « Une date » rend une date fixe."""
    a = App(br, url, now=dt.datetime(2026, 12, 6, 12, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    pg.set_viewport_size({"width": 320, "height": 760})
    lid = a.js("""const A = D.A(), l0 = Object.values(A.bud).find(x => A.bdg[x.budget].name === 'Courses');
      D.Store.put({...A.bdg[l0.budget], id: 'bdg_vac', name: 'Vacances'}); D.Store.put({...l0, id: 'bud_vac', budget: 'bdg_vac', amount: 600, hist: [], ov: {}, dur: {n: 1, u: 'y'}, start: '2026-03-01', first: '2027-02-21', once: false, dueSince: '2026-11-01'});
      return 'bud_vac';""")
    a.wait(500)
    a.js("D.SHEET.open({type: 'due', line: arg});", lid); a.wait(500)
    pg.click('.sheet button:has-text("Les vacances scolaires")'); a.wait(300)
    check(pg.locator('.vacgrid button.on').inner_text() == "Hiver", "février doit proposer les vacances d'hiver")
    info = pg.locator(".vacinfo").inner_text()
    check("dimanche 21 févr. 2027" in info and "dernier jour des vacances d'hiver" in info, "date de cette fois : %r" % info)
    cut = pg.evaluate(CUTJS)
    check(not [c for c in cut if c in ("Les vacances scolaires", "Premier jour", "Dernier jour", "Toussaint", "Printemps")], "texte coupé : %s" % cut)
    pg.click('.vacgrid button:has-text("Été")'); a.wait(200)
    check("mercredi 1 sept. 2027" in pg.locator(".vacinfo").inner_text(), "été, dernier jour : veille de la rentrée du 2 sept. 2027")
    pg.click('.sheet button:has-text("Premier jour")'); a.wait(200)
    check("samedi 3 juil. 2027" in pg.locator(".vacinfo").inner_text(), "été, premier jour : 3 juillet 2027")
    pg.click('.sheet button:has-text("Dernier jour")'); pg.click('.vacgrid button:has-text("Hiver")'); a.wait(200)
    pg.locator('.sheet button.btn.pri:has-text("Enregistrer")').click(); a.wait(600)
    l = a.js("return D.A().bud[arg];", lid)
    check(l.get("school") == {"v": "hiver", "edge": "fin"} and l["first"] == "2027-02-21" and l["start"] == "2026-03-01", "ligne enregistrée : %s" % {k: l.get(k) for k in ("school", "first", "start")})
    due = a.js("const l = D.normLine(D.A().bud[arg]); return D.periodsOf(l, '2026-12-06', '2029-12-31').map(p => [p[0], p[1], D.dueDay(l, p[1])]);", lid)
    check(due[:3] == [["2026-03-01", "2027-02-28", "2027-02-21"], ["2027-03-01", "2028-02-29", "2028-02-27"], ["2028-03-01", "2029-02-28", "2029-02-27"]], "dates d'hiver suivant le calendrier : %s" % due[:3])
    # Prévisions : le reste est retiré le jour des vacances
    occ = a.js("return D.occurrences('2028-03-31').filter(o => o.kind === 'bud' && o.name.includes('Vacances')).map(o => o.date);")
    check("2028-02-27" in occ, "le reste 2028 doit être retiré le 27 févr. 2028 : %s" % occ)
    # vignette : repère 🎒
    a.js("D.NAV.push({v: 'line', id: arg});", lid); a.wait(600)
    check("🎒 Dernier jour des vacances d'hiver (zone C)" in a.body(), "la fiche de l'enveloppe doit dire qu'elle suit les vacances")
    # retour à une date fixe
    a.js("D.SHEET.open({type: 'due', line: arg});", lid); a.wait(500)
    pg.click('.sheet button:has-text("Une date")'); a.wait(200)
    pg.fill("#du-d", "2027-02-14"); a.wait(100)
    pg.locator('.sheet button.btn.pri:has-text("Enregistrer")').click(); a.wait(600)
    l = a.js("return D.A().bud[arg];", lid)
    check(not l.get("school") and l["first"] == "2027-02-14", "« Une date » doit enlever le calendrier : %s" % {k: l.get(k) for k in ("school", "first")})
    a.no_errors("vacances scolaires")
    a.close()


@test
def etsi_previsions(br, url):
    """v113 : Prévisions › « Et si… ? » : on modifie une échéance (loyer) et on enlève un budget ; les barres = le calcul de Prévisions
    dans la vue simulée, ta compta en pointillés, « Tes changements » listés, rien n'est écrit dans ta compta ; « Ma compta » efface tout."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    pg.set_viewport_size({"width": 320, "height": 760})
    j = a.acc_id("Joint")
    a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', mainAcc: arg, prevSpan: 12});", j); a.wait(300)
    a.js("D.NAV.tab('prev');"); a.wait(600)
    real0 = real_docs(a)
    sq = lambda x: "".join(ch for ch in x if not ch.isspace() and ch not in "\u202f\u00a0")
    bars0 = pg.eval_on_selector_all("main .pv button[aria-label]", "els => els.map(e => e.getAttribute('aria-label'))")
    check("Et si… ?" in a.body() and "Échéancier" in a.body() and "Analyses" in a.body(), "les trois vignettes doivent être là")
    pg.click('button.plink:has-text("Et si")'); a.wait(400)
    pg.fill("#ep-q", "loyer"); a.wait(300)
    pg.click('.sheet button.row:has-text("Loyer")'); a.wait(400)
    loy = a.js("return Object.values(D.A().sch).find(s => s.name === 'Loyer');")
    nv = round(abs(loy["amount"]) + 500, 2)
    pg.fill("#se-a", str(nv).replace(".", ",")); a.wait(200)
    pg.click('.sheet button:has-text("Voir dans mes Prévisions")'); a.wait(800)
    h = a.js("return D.ETSI.h;")
    check(len(h) == 1 and h[0]["t"] == "chg" and abs(h[0]["amount"] + nv) < .01, "changement enregistré : %s" % h)
    body = a.body()
    check("Et si… · 1 changement" in body and "il te resterait" in body and "Ta compta ne bouge pas" in body, "bandeau « Et si… » absent")
    check("Loyer" in body and "modifiée" in body and "au lieu de" in body, "« Tes changements » doit lister le loyer")
    bars = pg.eval_on_selector_all("main .pv button[aria-label]", "els => els.map(e => e.getAttribute('aria-label'))")
    want = a.js("const hy = D.ETSI.h, ac = D.A().acc[arg]; return D.withView(D.simView(hy), D.simKey(hy), () => D.prevPoints(ac, 12).out.map(p => D.dayShort(p[0]) + ' : ' + D.fmt(p[1])));", j)
    check([sq(x) for x in bars] == [sq(x) for x in want], "barres ≠ calcul de Prévisions dans la vue simulée :\n%s\n%s" % (bars[:3], want[:3]))
    check(bars != bars0, "le loyer plus cher doit changer les barres du Joint")
    check(pg.locator("main .pghost").count() > 0, "ta compta doit apparaître en pointillés")
    cut = pg.evaluate(CUTJS.replace("'main button, main span, main b, main label, main div, .sheet button, .sheet span, .sheet b, .sheet label, .sheet div'", "'.etsil button, .etsil span, .etsil b, .etsil div, .etsiband span, .etsiband b, .etsiband button, .plinks button, .plinks span, .plinks b, main .pvar span, main .pvar b'"))
    check(not cut, "texte coupé à 320 px dans « Et si… » : %s" % cut)
    # un budget enlevé, depuis l'onglet Un budget
    pg.click('.etsil button.link:has-text("Ajouter un changement")'); a.wait(400)
    pg.click('.sheet .simseg button:has-text("Un budget")'); a.wait(300)
    pg.locator(".sheet .card button.row").first.click(); a.wait(400)
    pg.click('.sheet button:has-text("Enlever")'); a.wait(800)
    h = a.js("return D.ETSI.h;")
    check(len(h) == 2 and any(x["t"] == "del" and x["k"] == "bud" for x in h), "budget enlevé attendu : %s" % h)
    check("Et si… · 2 changements" in a.body() and "enlevé" in a.body(), "deux changements attendus")
    check(real_docs(a) == real0, "ta compta a changé pendant l'essai")
    # gardé en changeant d'onglet ; « ✕ » retire un changement ; « Ma compta » efface tout
    a.js("D.NAV.tab('budgets');"); a.wait(400); a.js("D.NAV.tab('prev');"); a.wait(500)
    check("Et si… · 2 changements" in a.body(), "les changements doivent rester en changeant d'onglet")
    pg.locator('.etsil button[aria-label^="Retirer le changement"]').first.click(); a.wait(500)
    check(len(a.js("return D.ETSI.h;")) == 1, "✕ doit retirer un changement")
    pg.click(".etsiband button"); a.wait(600)
    check(a.js("return D.ETSI.h.length;") == 0 and "Et si… ·" not in a.body() and "il te restera" in a.body(), "« Ma compta » doit tout effacer")
    bars1 = pg.eval_on_selector_all("main .pv button[aria-label]", "els => els.map(e => e.getAttribute('aria-label'))")
    check(bars1 == bars0, "après « Ma compta », les barres doivent redevenir celles de ta compta")
    check(real_docs(a) == real0, "ta compta a changé")
    a.no_errors("Et si…")
    a.close()


@test
def simulation_retiree(br, url):
    """v111 : la page Simuler est retirée : plus d'entrée dans Réglages, ni dans Analyses, ni dans le détail du cash ; le reste ne bouge pas."""
    a = App(br, url)
    a.import_ic(FICTIF)
    a.js("D.NAV.push({v: 'settings'});"); a.wait(500)
    check("Simuler" not in a.body() and "Prévoir" not in a.body(), "Réglages : Simuler doit avoir disparu")
    a.js("D.NAV.tab('analyses');"); a.wait(600)
    check("Aller plus loin" in a.body() and "Simuler" not in a.body(), "Analyses : Simuler doit avoir disparu")
    a.no_errors("Simuler retirée")
    a.close()


def simulation_etape1(br, url):  # v111 : page retirée de l'app, test gardé pour mémoire
    """v107, Simuler étape 1 (maquette A) : Réglages › Simuler ; « Identique à ta compta » ; pastilles des comptes ; période 3 à 36 mois
    (ouverte sur celle des Prévisions) ; courbe graduée ; pour CHAQUE compte et chaque période, la courbe de Simuler est, jour par jour et au
    centime, celle que calcule Prévisions, et colle à un calcul indépendant (solde + opérations à venir) ; un scénario enregistré
    (étape 2) n'est jamais appliqué ; rien n'est écrit."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    sc = {"k": "sim", "id": "sim_t", "name": "Essai", "color": "rose", "hyps": [{"hid": "x", "t": "add", "name": "Énorme", "amount": -99999, "acc": a.acc_id("Joint"), "date": "2027-01-10", "every": "m"}]}
    a.js("D.Store.put(arg);", sc); a.wait(400)
    real0 = real_docs(a)
    a.js("D.NAV.push({v: 'settings'});"); a.wait(400)
    pg.click('main .row:has-text("Simuler")'); a.wait(900)
    body = a.body()
    check("Identique à ta compta" in body and a.js("return D.SIMED.get().length;") == 0, "Simuler doit s'ouvrir sans changement (un scénario enregistré ne s'ouvre que si on le touche)")
    check(pg.locator(".simpills button").count() >= 3, "pastilles des comptes absentes")
    check(pg.locator("main svg text").count() >= 6, "courbe sans graduations")
    a.no_errors("Simuler étape 1")
    ids = a.js("return D.accList().filter(x => x.type !== 'pret' && x.type !== 'carte').map(x => [x.id, x.name]);")
    sq = lambda x: "".join(ch for ch in x if not ch.isspace() and ch not in "\u202f\u00a0")
    for acc_id, nm in ids:
        # les barres de Prévisions de ce compte (12 mois), lues à l'écran
        a.js("D.Store.put({...D.S(), k: 'set', id: 'set_main', mainAcc: arg, prevSpan: 12});", acc_id); a.wait(300)
        a.js("D.NAV.tab('prev');"); a.wait(600)
        bars = pg.eval_on_selector_all("main .pv button[aria-label]", "els => els.map(e => e.getAttribute('aria-label'))")
        check(len(bars) >= 10, "%s : barres de Prévisions introuvables (%s)" % (nm, len(bars)))
        pts = a.js("const a = D.A().acc[arg]; return D.simPoints(a, 12, D.simStopDay(a)).out.map(p => D.dayShort(p[0]) + ' : ' + D.fmt(p[1]));", acc_id)
        check([sq(x) for x in bars] == [sq(x) for x in pts], "%s : Simuler ne donne pas les mêmes points que les barres de Prévisions :\n%s\n%s" % (nm, bars[:4], pts[:4]))
        # la page Simuler : le chiffre affiché « Le … » est la dernière barre, « Au plus bas » la plus basse
        a.js("D.NAV.push({v: 'sim'});"); a.wait(700)
        pg.click('.simpills button:has-text("%s")' % nm); a.wait(250)
        pg.click('.simseg button[aria-label="12 mois"]'); a.wait(250)
        fin = pg.inner_text(".simstats > div:last-child b")
        check(sq(fin) == sq(a.js("const a = D.A().acc[arg]; const o = D.simPoints(a, 12, D.simStopDay(a)).out; return D.fmt0(o[o.length - 1][1]);", acc_id)), "%s : chiffre de fin affiché %s" % (nm, fin))
        # un autre jour d'arrêt (le 10) : les points sont les soldes du 10 de chaque mois
        pg.locator("#sim-day").select_option("10"); a.wait(300)
        r = a.js("""const a = D.A().acc[arg], o = D.simPoints(a, 12, 10).out, t = D.today(), ser = D.dailySeries([a.id], t, D.addMonths(t, 13)), by = {}; for (const p of ser) by[p[0]] = p[1];
          return {ok: o.length === 12 && o.every(p => p[0].slice(8) === '10' && Math.abs(by[p[0]] - p[1]) < 0.005), n: o.length};""", acc_id)
        check(r["ok"], "%s : arrêté au 10 : %s" % (nm, r))
        pg.click('.simtg button:has-text("Jour par jour")'); a.wait(300)
        a.no_errors("Simuler " + nm)
        a.js("D.NAV.pop && D.NAV.pop();"); a.wait(200)
    real0 = real_docs(a)   # le test a changé le compte des Prévisions (réglage d'affichage) : nouvelle référence
    a.js("D.NAV.push({v: 'sim'});"); a.wait(700)
    pg.locator("main svg[role=img]").first.click(position={"x": 200, "y": 80}); a.wait(200)
    check(pg.locator('main [role=status]:has-text(" : ")').count() >= 1, "toucher la courbe devrait afficher le solde du jour")
    # aucun texte coupé, même sur un petit iPhone (320 px de large)
    pg.set_viewport_size({"width": 320, "height": 700}); a.wait(400)
    for _ in range(2):
        cut = pg.evaluate("""() => { const out = [...document.querySelectorAll('main button, main span, main b, main label, main div')].filter(e => e.textContent.trim() && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1)).map(e => e.textContent.trim().slice(0, 30));
          const s = document.querySelector('#sim-day'), c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(s); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          if (c.measureText(s.options[s.selectedIndex].text).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) > s.clientWidth) out.push('menu Arrêté au'); return out; }""")
        check(not cut, "texte coupé à 320 px : %s" % cut)
        pg.click('.simtg button:has-text("Jour par jour")'); a.wait(200)
    pg.set_viewport_size({"width": 390, "height": 844}); a.wait(300)
    check(real_docs(a) == real0, "Simuler a modifié la vraie gestion")
    all_screens(a)
    a.close()


def simulation_etape2(br, url):  # v111 : page retirée de l'app, test gardé pour mémoire
    """v109, Simuler étape 2 (maquette B « l'échéancier en miroir ») : sous la courbe, l'échéancier et les budgets du compte dans la simulation ;
    modifier le loyer (montant dès une date) → « modifiée », ancien montant barré, courbe « ta compta » en pointillé, partage refait (Joint à
    l'équilibre, Courant en baisse) ; changer fréquence (trimestre) et compte d'une échéance → « déplacée » ; enlever puis « Rétablir » ;
    ajouter une échéance ; budgets : modifier, enlever, ajouter ; enregistrer, rouvrir ; aucun texte coupé à 320 px ; ta compta jamais modifiée."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    j, cour = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("D.NAV.push({v: 'joint'});"); a.wait(400)
    pg.click('main button:has-text("Configurer")'); a.wait(400)
    sh = pg.locator(".sheet")
    sh.locator("#pr-f").select_option(cour); sh.locator("#pr-n").fill("Claire"); sh.locator("#pr-m").fill("3000"); sh.locator("#pr-p").fill("2000")
    sh.locator('button:has-text("Enregistrer")').last.click(); a.wait(500)
    loyer = a.js("return Object.values(D.A().sch).find(s => s.name === 'Loyer');")
    a.js("D.SHEET.open({type: 'op', kind: 'sch', src: D.A().sch[arg]});", loyer["id"]); a.wait(500)
    pg.locator('.sheet [role=switch]:has-text("Au prorata des salaires")').click(); a.wait(200)
    pg.locator('.sheet button:has-text("Enregistrer")').last.click(); a.wait(900)
    real0 = real_docs(a)
    a.js("D.NAV.push({v: 'sim'});"); a.wait(900)
    pg.click('.simpills button:has-text("Joint")'); a.wait(300)
    check(pg.locator('.simrow:has-text("Loyer")').count() == 1, "le loyer doit figurer dans l'échéancier du Joint")
    # ↕ modifier le loyer : le double dès avril
    pg.click('.simrow:has-text("Loyer") .simrow-b'); a.wait(400)
    check("Dans ta compta" in pg.inner_text(".sheet"), "fenêtre Modifier")
    pg.fill("#se-a", str(abs(loyer["amount"]) * 2)); pg.fill("#se-f", "2027-04-01")
    pg.click('.sheet button:has-text("Appliquer dans la simulation")'); a.wait(1000)
    body = a.body()
    check("1 changement" in body and "modifiée" in body, "loyer modifié : bandeau, étiquette")
    pg.click('.simpills button:has-text("Courant")'); a.wait(400)
    check("au lieu de" in a.body(), "Courant : la fin devrait être comparée à ta compta (« au lieu de »)")
    pg.click('.simpills button:has-text("Joint")'); a.wait(300)
    check(pg.locator('main svg[role=img] path[stroke-dasharray="5 5"]').count() >= 1, "courbe « ta compta » en pointillé absente")
    check("Partage recalculé" in body, "partage du loyer non recalculé")
    r = a.js("""const h = D.SIMED.get(), v = D.simView(h), [J, C] = arg, A = D.A();
      const e = (id) => { const ac = A.acc[id], d = D.simStopDay(ac); const r = D.simPoints(ac, 12, d).out, s = D.withView(v, 'x', () => D.simPoints(D.A().acc[id], 12, d)).out; return [r[r.length - 1][1], s[s.length - 1][1]]; };
      return {j: e(J), c: e(C)};""", [j, cour])
    check(near(r["j"][0], r["j"][1], 2) and r["c"][1] < r["c"][0] - 1000, "loyer au prorata : Joint à l'équilibre, Courant en baisse : %s" % r)
    # fréquence et compte : une autre échéance du Joint, chaque trimestre, sur le Courant
    other = a.js("return Object.values(D.A().sch).find(s => s.account === arg && !s.prAuto && s.name !== 'Loyer' && s.freq?.u === 'm' && (s.freq?.n || 1) === 1 && s.amount < 0 && !s.paused)?.name;", j)
    if other:
        pg.click('.simrow:has-text("%s") .simrow-b' % other); a.wait(400)
        pg.click('.sheet .simgrid2 button:has-text("Chaque trimestre")'); pg.locator("#se-c").select_option(cour)
        pg.click('.sheet button:has-text("Appliquer dans la simulation")'); a.wait(800)
        check(pg.locator('.simrow:has-text("%s"):has-text("déplacée")' % other).count() == 1, "échéance passée sur le Courant : « déplacée » attendu sur le Joint")
        n = a.js("""const h = D.SIMED.get(), v = D.simView(h), s = Object.values(v.sch).find(x => x.name === arg[0]); const end = D.addMonths(D.today(), 12);
          return {acc: s.account, n: D.withView(v, 'y', () => D.occurrences(end).filter(o => o.sch === s.id || o.src === s.id || (o.name === arg[0] && o.account === arg[1])).length)};""", [other, cour])
        check(n["acc"] == cour and 3 <= n["n"] <= 5, "fréquence trimestrielle sur le Courant : %s" % n)
        pg.click('.simpills button:has-text("Courant")'); a.wait(300)
        check(pg.locator('.simrow:has-text("%s"):has-text("modifiée")' % other).count() >= 1, "l'échéance déplacée doit apparaître dans le Courant")
        pg.click('.simpills button:has-text("Joint")'); a.wait(300)
    # − enlever puis rétablir
    third = a.js("return Object.values(D.A().sch).find(s => s.account === arg[0] && !s.prAuto && s.name !== 'Loyer' && s.name !== arg[1] && !s.paused)?.name;", [j, other or ""])
    if third:
        pg.click('.simrow:has-text("%s") .simrow-b' % third); a.wait(400)
        pg.click('.sheet button:has-text("Enlever")'); a.wait(700)
        check(pg.locator('.simrow:has-text("%s"):has-text("enlevée")' % third).count() == 1, "« enlevée » attendu")
        pg.click('.simrow:has-text("%s") button:has-text("Rétablir")' % third); a.wait(600)
        check(pg.locator('.simrow:has-text("%s"):has-text("enlevée")' % third).count() == 0, "« Rétablir » sans effet")
    # + ajouter une échéance
    pg.click('main button:has-text("+ Ajouter une échéance")'); a.wait(400)
    pg.fill("#se-n", "Crédit voiture"); pg.fill("#se-a", "250"); pg.fill("#se-f", "2027-03-05")
    pg.click('.sheet button:has-text("Ajouter à la simulation")'); a.wait(800)
    check(pg.locator('.simrow:has-text("Crédit voiture"):has-text("ajoutée")').count() == 1, "échéance ajoutée absente")
    # budgets : modifier, enlever, ajouter
    pg.click('.simseg button:has-text("Budgets")'); a.wait(400)
    nb = pg.locator(".simrow").count()
    if nb:
        pg.locator(".simrow .simrow-b").first.click(); a.wait(400)
        pg.fill("#se-a", "1"); pg.click('.sheet button:has-text("Appliquer dans la simulation")'); a.wait(700)
        check(pg.locator('.simrow:has-text("modifiée")').count() >= 1, "budget modifié : étiquette absente")
        if nb > 1:
            pg.locator(".simrow .simrow-b").nth(1).click(); a.wait(400)
            pg.click('.sheet button:has-text("Enlever")'); a.wait(700)
            check(pg.locator('.simrow:has-text("enlevée")').count() >= 1, "budget enlevé : étiquette absente")
    pg.click('main button:has-text("+ Ajouter un budget")'); a.wait(400)
    pg.fill("#se-n", "Charges copro"); pg.fill("#se-a", "150")
    pg.click('.sheet button:has-text("Ajouter à la simulation")'); a.wait(800)
    check(pg.locator('.simrow:has-text("Charges copro"):has-text("ajoutée")').count() == 1, "budget ajouté absent")
    a.no_errors("simulation étape 2")
    check(real_docs(a) == real0, "ta compta a été modifiée par la simulation")
    # aucun texte coupé à 320 px, page et fenêtre Modifier
    pg.set_viewport_size({"width": 320, "height": 700}); a.wait(400)
    for tb in ["Budgets", "Échéancier"]:
        pg.click('.simseg button:has-text("%s")' % tb); a.wait(300)
        cut = pg.evaluate(CUTJS)
        check(not cut, "texte coupé à 320 px (%s) : %s" % (tb, cut))
    pg.click('.simrow:has-text("Loyer") .simrow-b'); a.wait(400)
    cut = pg.evaluate(CUTJS); check(not cut, "texte coupé à 320 px (Modifier) : %s" % cut)
    a.js("D.SHEET.close();"); a.wait(300)
    pg.set_viewport_size({"width": 390, "height": 844}); a.wait(300)
    # enregistrer, rouvrir
    n_h = a.js("return D.SIMED.get().length;")
    pg.click('main button:has-text("Enregistrer ce scénario")'); a.wait(300)
    pg.fill("#sim-nm", "Loyer qui double"); pg.click('main .card button:has-text("Enregistrer")'); a.wait(600)
    check(a.js("return D.sims().length;") == 1, "scénario non enregistré")
    pg.reload(); a.wait(1500)
    a.js("D.NAV.push({v: 'sim'});"); a.wait(900)
    check("Identique à ta compta" in a.body() and a.js("return D.SIMED.get().length;") == 0, "la page doit rouvrir sur ta compta")
    pg.click('.simchip:has-text("Loyer qui double")'); a.wait(800)
    check(a.js("return D.SIMED.get().length;") == n_h, "scénario rouvert incomplet")
    check(real_docs(a) == real0, "ta compta a été modifiée")
    all_screens(a)
    a.close()


@test
def simulation_budget_enleve(br, url):
    """v110 : enlever un budget dans Simuler fait toujours remonter la courbe de son compte (jamais l'inverse), y compris une enveloppe datée
    sur un livret (avant : son reste était mis de côté « à décider » dès aujourd'hui) ; ta compta ne change pas."""
    a = App(br, url)
    a.import_ic(FICTIF)
    lv = a.acc_id("Livret")
    t = a.js("return D.today();")
    y = t[:4]
    variants = {"mensuel": "{dur:{n:1,u:'m'}}", "annuel": "{dur:{n:1,u:'y'}, start:'%s-01-01'}" % y,
                "datee": "{dur:{n:1,u:'y'}, start:'%s-01-01', first:'%s-12-31', dueSince:'%s-01-01'}" % (y, y, y),
                # v118 : enveloppe qui suit les vacances, enlevée au 1er janvier : sa période en cours est coupée, son argent doit être libéré
                "vacances_janvier": "{dur:{n:1,u:'y'}, start:'%s-01-01', first:'%s-07-01', dueSince:'%s-01-01', school:{v:'ete', edge:'fin'}}" % (y, y, y),
                "datee_janvier": "{dur:{n:1,u:'y'}, start:'%s-01-01', first:'%s-07-31', dueSince:'%s-01-01'}" % (y, y, y)}
    froms = {"vacances_janvier": "%d-01-01" % (int(y) + 1), "datee_janvier": "%d-01-01" % (int(y) + 1)}
    for name, extra in variants.items():
        lid = a.js("""const A = D.A(), l0 = Object.values(A.bud).find(x => A.bdg[x.budget].name === 'Courses'), bid = 'bdg_t_%s', lid = 'bud_t_%s';
          D.Store.put({...A.bdg[l0.budget], id: bid, name: 'Test %s', accounts: [arg], payWith: null});
          D.Store.put({...l0, id: lid, budget: bid, amount: 1200, hist: [], ov: {}, ...%s}); return lid;""" % (name, name, name, extra), lv)
        a.wait(800)
        real0 = real_docs(a)
        r = a.js("""const hy = [{hid: 'h', t: 'del', k: 'bud', id: arg[1], from: arg[2]}];
          const s0 = D.withView(D.simView([]), 'e0' + arg[1], () => D.simSeries(arg[0], 14)), s1 = D.withView(D.simView(hy), 'e1' + arg[1], () => D.simSeries(arg[0], 14));
          const m = new Map(s0.map(p => [p[0], p[1]])); return s1.filter(p => m.has(p[0])).map(p => [p[0], m.get(p[0]), p[1]]);""", [lv, lid, froms.get(name)])
        check(len(r) > 100, "%s : courbe trop courte" % name)
        low = [x for x in r if x[2] < x[1] - 0.5]
        check(not low, "%s : budget enlevé, le livret ne doit jamais être plus bas que ta compta (%s)" % (name, low[:2]))
        check(r[-1][2] > r[-1][1] + 100, "%s : budget enlevé, le livret doit finir plus haut (%s au lieu de %s)" % (name, r[-1][2], r[-1][1]))
        check(real_docs(a) == real0, "%s : ta compta a changé pendant le calcul" % name)
        a.js("const A = D.A(); D.Store.del(A.bud[arg]); D.Store.del(A.bdg['bdg_t_%s']);" % name, lid); a.wait(600)
    a.close()


@test
def simulation_moteur(br, url):
    """Moteur des hypothèses (prêt pour l'étape 2) : vue « réel + hypothèses » jamais enregistrée ; loyer du Joint au prorata (partage refait,
    Joint à l'équilibre) ; achat une fois ; virement ; crédit (mensualité) ; budget ; dépense / rentrée « au prorata » ; salaires du prorata ;
    carte à débit différé ; prêt changé ou arrêté ; seuils (« de justesse ») ; aucune écriture pendant un calcul."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    j, cour = a.acc_id("Joint"), a.acc_id("Courant")
    a.js("D.NAV.push({v: 'joint'});"); a.wait(400)
    pg.click('main button:has-text("Configurer")'); a.wait(400)
    sh = pg.locator(".sheet")
    sh.locator("#pr-f").select_option(cour); sh.locator("#pr-n").fill("Claire"); sh.locator("#pr-m").fill("3000"); sh.locator("#pr-p").fill("2000")
    sh.locator('button:has-text("Enregistrer")').last.click(); a.wait(500)
    loyer = a.js("return Object.values(D.A().sch).find(s => s.name === 'Loyer');")
    a.js("D.SHEET.open({type: 'op', kind: 'sch', src: D.A().sch[arg]});", loyer["id"]); a.wait(500)
    pg.locator('.sheet [role=switch]:has-text("Au prorata des salaires")').click(); a.wait(200)
    pg.locator('.sheet button:has-text("Enregistrer")').last.click(); a.wait(900)
    real0 = real_docs(a)
    hy = [{"hid": "t1", "t": "chg", "k": "sch", "id": loyer["id"], "amount": loyer["amount"] * 2, "was": loyer["amount"], "from": "2027-04-01"}]
    r = a.js("const [h, J, C] = arg, R = D.simResult(h, 12), p = R.per; return {j: [p[J].end, p[J].rend], c: [p[C].end, p[C].rend], share: R.share};", [hy, j, cour])
    check(r["share"] and r["share"]["me"] > 0 and near(r["share"]["me"] + r["share"]["her"], abs(loyer["amount"]), 1.5), "partage du loyer : %s" % r["share"])
    check(near(r["j"][0], r["j"][1], 2) and r["c"][0] < r["c"][1] - 1000, "loyer au prorata : Joint à l'équilibre, Courant en baisse : %s / %s" % (r["j"], r["c"]))
    base = a.js("const R = D.simResult([], 12); const o = {}; for (const id in R.per) o[id] = R.per[id].end; return o;")
    c2 = a.js("return D.simResult([{hid: 'v', t: 'add', name: 'Vélo', amount: -3200, acc: arg, date: '2027-03-10', every: 'once'}], 12).per[arg].end;", cour)
    check(near(c2, base[cour] - 3200, 1), "achat une fois : %s vs %s" % (c2, base[cour]))
    liv = a.js("return D.accList().find(x => x.type === 'epargne')?.id || null;")
    if liv:
        tr = a.js("const R = D.simResult([{hid: 'v1', t: 'add', name: 'Apport', amount: -1000, acc: arg[0], to: arg[1], date: '2027-01-15', every: 'once'}], 12); return [R.per[arg[0]].end, R.per[arg[1]].end];", [liv, cour])
        check(near(tr[0], base[liv] - 1000, 1) and near(tr[1], base[cour] + 1000, 1), "virement : %s" % tr)
    cr = a.js("return D.simResult([{hid: 'c1', t: 'credit', name: 'Crédit', capital: 12000, rate: 0, years: 1, ins: 0, acc: arg, date: '2027-01-05'}], 24).per[arg].end;", cour)
    check(near(cr, a.js("return D.simResult([], 24).per[arg].end;", cour) - 12000, 1), "crédit 12 000 € à 0 %% sur 1 an : %s" % cr)
    check(near(a.js("return D.loanMonthly(300000, 3.4, 300);"), 1485.6, 1), "mensualité 300 000 € à 3,4 % sur 25 ans")
    bd = a.js("return D.simResult([{hid: 'b1', t: 'bud', name: 'Copro', amount: 150, per: 'm', acc: arg, date: '2027-01-01'}], 12).per[arg].end;", cour)
    check(base[cour] - 1800 < bd < base[cour] - 1000, "nouveau budget : %s vs %s" % (bd, base[cour]))
    prj = a.js("const R = D.simResult([{hid: 'r1', t: 'add', name: 'Charge', amount: -500, acc: arg[0], date: '2027-01-10', every: 'm', prorata: true}], 12); return [R.per[arg[0]].end, R.per[arg[1]].end, R.share];", [j, cour])
    check(prj[2] and prj[2]["me"] > 0 and abs(prj[0] - base[j]) < abs(prj[1] - base[cour]), "dépense au prorata : %s" % prj)
    sal = a.js("const R = D.simResult([{hid: 'p1', t: 'pr', from: '2027-01', me: 3000, partner: 4000}], 12); return [R.per[arg].end, D.prRatio('2027-02')];", cour)
    check(sal[0] > base[cour] + 100 and near(sal[1], 0.6, 0.01), "salaires du prorata simulés : %s" % sal)
    card = a.js("return Object.values(D.A().acc).find(c => c.type === 'carte' && !c.imm && c.linked && !c.hidden) || null;")
    if card:
        cd = a.js("const R = D.simResult([{hid: 'k1', t: 'add', name: 'Meubles', amount: -400, acc: arg.linked, card: arg.id, date: '2027-02-10', every: 'once'}], 12); const x = R.per[arg.linked]; const i = x.sim.findIndex(p => p[0] === '2027-02-20'), k = x.sim.findIndex(p => p[0] === '2027-03-20'); return [x.sim[i][1] - x.real[i][1], x.sim[k][1] - x.real[k][1]];", card)
        check(near(cd[0], 0, 0.5) and near(cd[1], -400, 0.5), "carte à débit différé : %s" % cd)
    loan = a.js("return Object.values(D.A().acc).find(x => x.type === 'pret' && x.loan?.payment);")
    if loan:
        lf = loan["loan"]["from"]
        e = a.js("const [l, f] = arg; return [D.simResult([], 12).per[f].end, D.simResult([{hid: 'l1', t: 'chg', k: 'loan', id: l.id, amount: -(l.loan.payment + 200), was: -l.loan.payment, from: '2027-02-01'}], 12).per[f].end, D.simResult([{hid: 'l2', t: 'del', k: 'loan', id: l.id, from: '2027-02-01'}], 12).per[f].end];", [loan, lf])
        check(e[1] < e[0] - 1000 and e[2] > e[0] + 1000, "prêt changé / arrêté : %s" % e)
    if liv:
        a.js("D.Store.put({...D.A().acc[arg], warn: 99999999});", liv); a.wait(400)
        real0 = real_docs(a)
        tg = a.js("const R = D.simResult([{hid: 't1', t: 'add', name: 'X', amount: -10, acc: arg, date: '2027-01-10', every: 'once'}], 12); return [R.tight.map(x => x.id), R.bad.map(x => x.id)];", liv)
        check(liv in tg[0] and liv not in tg[1], "« de justesse » : %s" % tg)
    n0 = a.js("return Object.keys(D.A().tx).length;")
    a.js("D.withView(D.simView([]), 'x', () => D.Store.put({k: 'tx', id: 'tx_sim_no', account: arg, date: D.today(), name: 'Interdit', amount: -10, splits: [{amount: -10, cat: null}], st: 'creee'}));", cour); a.wait(300)
    check(a.js("return Object.keys(D.A().tx).length;") == n0 and real_docs(a) == real0, "écriture passée pendant un calcul")
    a.close()


@test
def virement_deux_categories(br, url):
    """Virement à deux catégories (v70) : fiche « Au départ / À l'arrivée », catégorie d'arrivée reprise de celle du départ puis changée, effet sur chaque budget ; l'enveloppe du départ diminue, celle de l'arrivée augmente, rien n'est compté comme dépense (budgets, Analyses, bilan) ; échéance à deux catégories comptée chaque mois ; un virement avec la seule catégorie de départ garde l'ancien sens."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv, cour = a.acc_id("Livret"), a.acc_id("Courant")
    norm = lambda x: x.replace(" ", " ").replace("\xa0", " ")
    a.js("""const [liv, cour] = arg, m0 = D.today().slice(0, 8) + '01';
      return D.Store.bulk([['put', {k: 'cat', id: 'cat_t_g', name: 'Cadeaux test', type: 'dep', parent: null}], ['put', {k: 'cat', id: 'cat_t_x', name: 'Extra test', type: 'dep', parent: null}],
      ['put', {k: 'bdg', id: 'bdg_t_g', name: 'Cadeaux B', accounts: [liv], hidden: false, order: 31}], ['put', {k: 'bdg', id: 'bdg_t_x', name: 'Extra B', accounts: [cour], hidden: false, order: 32}],
      ['put', {k: 'bud', id: 'bud_t_g', budget: 'bdg_t_g', cat: 'cat_t_g', amount: 200, income: false, start: m0, end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}],
      ['put', {k: 'bud', id: 'bud_t_x', budget: 'bdg_t_x', cat: 'cat_t_x', amount: 100, income: false, start: m0, end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}],
      ['put', {k: 'tx', id: 'tx_t_x60', account: cour, date: D.today(), name: 'Sortie test', amount: -60, splits: [{amount: -60, cat: 'cat_t_x'}], st: 'pointee', pay: 'cb'}]]);""", [liv, cour]); a.wait(400)
    k = a.js("return D.today().slice(0, 7);")
    at = lambda l, d=None: a.js("const x = D.lineAt(D.lineById(arg[0]), arg[1] || D.today()); return x && [x.bud, x.spent, x.rest];", [l, d])
    fl0 = a.js("return D.flows(arg, D.today().slice(0, 8) + '01', D.addDays(D.today(), 40)).exp;", liv)
    bil0 = a.js("return D.monthBilan(arg).exp;", k)
    check(at("bud_t_g") == [200, 0, 200] and at("bud_t_x") == [100, 60, 40], "budgets de départ : %s %s" % (at("bud_t_g"), at("bud_t_x")))
    # la fiche
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Virement").click(); a.wait(200)
    txt = sh.inner_text()
    check("Au départ" in txt and "À l'arrivée" in txt and sh.locator("#op-cat2").count() == 1 and sh.locator('label[for="op-to"]').count() == 1, "fiche du virement : %r" % txt[:400])
    sh.locator("#op-amt").fill("150")
    sh.locator("#op-name").fill("Virement budgets test")
    sh.locator("#op-acc").select_option(label="Livret"); a.wait(150)
    sh.locator("#op-to").select_option(label="Courant"); a.wait(150)
    sh.locator("#op-cat").click(); a.wait(300)
    sh.locator(".frow-grid .catbtn", has_text="Cadeaux test").first.click(); a.wait(200)
    check("Cadeaux test" in sh.locator("#op-cat2").inner_text(), "la catégorie d'arrivée doit reprendre celle du départ : %r" % sh.locator("#op-cat2").inner_text())
    sh.locator("#op-cat2").click(); a.wait(300)
    sh.locator(".frow-grid .catbtn", has_text="Extra test").first.click(); a.wait(200)
    check("Extra test" in sh.locator("#op-cat2").inner_text() and "Cadeaux test" in sh.locator("#op-cat").inner_text(), "catégories choisies : %r / %r" % (sh.locator("#op-cat").inner_text(), sh.locator("#op-cat2").inner_text()))
    fx = [norm(x) for x in sh.locator(".ffx").all_inner_texts()]
    check(len(fx) == 2 and "Cadeaux B" in fx[0] and "200 € → 50 €" in fx[0] and "−150 €" in fx[0] and "Extra B" in fx[1] and "40 € → 190 €" in fx[1] and "+150 €" in fx[1], "effet sur les budgets : %s" % fx)
    sh.locator(".btn.pri").last.click(); a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Virement budgets test');")
    check(t and t["account"] == liv and t["amount"] == -150 and t["splits"] == [{"to": cour, "amount": -150, "cat": "cat_t_g", "cat2": "cat_t_x"}], "virement enregistré : %s" % t)
    # budgets : l'argent passe de l'un à l'autre, sans dépense
    check(at("bud_t_g") == [50, 0, 50], "budget du départ : %s" % at("bud_t_g"))
    check(at("bud_t_x") == [250, 60, 190], "budget de l'arrivée : %s" % at("bud_t_x"))
    check(a.js("return D.lineActual(D.lineById('bud_t_g'), D.today().slice(0, 8) + '01', D.addDays(D.today(), 40));") == 0, "le virement ne doit pas compter en dépense")
    # Analyses et bilan : rien de compté
    check(a.js("return D.flows(arg, D.today().slice(0, 8) + '01', D.addDays(D.today(), 40)).exp;", liv) == fl0, "le virement compté dans les dépenses du livret")
    check(a.js("return D.monthBilan(arg).exp;", k) == bil0, "le virement compté dans le bilan du mois")
    # écrans
    a.js("D.NAV.push({v: 'budget', id: 'bdg_t_x'})"); a.wait(600)
    body = norm(pg.locator("main").last.inner_text())
    check("Reçus de " in body and "dont 150 € reçus" in body and "Virement budgets test" in body and "60,00 € dépensés" in body and "← Livret · Cadeaux test" in body, "écran du budget d'arrivée : %r" % body[:600])
    a.js("D.NAV.push({v: 'budget', id: 'bdg_t_g'})"); a.wait(600)
    body = norm(pg.locator("main").last.inner_text())
    check("· 150 € versés" in body and "Versés de " in body and "→ Courant · Extra test" in body, "écran du budget de départ : %r" % body[:600])
    a.js("D.NAV.tab('comptes')"); a.wait(200); a.js("return D.Store.put({...D.S(), k: 'set', id: 'set_main', bdgAcc: ''});"); a.js("D.NAV.tab('budgets')"); a.wait(600)
    cards = norm(" | ".join(pg.locator("main .bprow").all_inner_texts()))
    check("150 reçus" in cards.replace(" €", "") and "150 versés" in cards.replace(" €", ""), "vignettes : %r" % cards[:600])
    # réouverture : rien ne change, les deux catégories restent
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]})", t["id"]); a.wait(500)
    sh = pg.locator(".sheet").last
    check(sh.locator(".ffx").count() == 0 and "Extra test" in sh.locator("#op-cat2").inner_text(), "réouverture du virement")
    sh.locator(".btn.pri").last.click(); a.wait(500)
    check(a.js("return D.A().tx[arg].splits[0].cat2;", t["id"]) == "cat_t_x", "catégorie d'arrivée perdue en réenregistrant")
    # échéance à deux catégories : chaque mois
    a.js("""const [liv, cour] = arg; return D.Store.put({k: 'sch', id: 'sch_t_mv', account: liv, name: 'Virement mensuel test', amount: -30, splits: [{to: cour, amount: -30, cat: 'cat_t_g', cat2: 'cat_t_x'}], pay: 'virement', freq: {n: 1, u: 'm'}, next: D.addDays(D.today(), 9), anchor: Number(D.addDays(D.today(), 9).slice(8)), start: D.addDays(D.today(), 9), end: null, left: null, auto: false, skips: []});""", [liv, cour]); a.wait(400)
    nx = a.js("return D.addDays(D.today().slice(0, 8) + '01', 45);")
    check(at("bud_t_g") == [20, 0, 20] and at("bud_t_x") == [280, 60, 220], "échéance comptée ce mois-ci : %s %s" % (at("bud_t_g"), at("bud_t_x")))
    check(at("bud_t_g", nx) == [170, 0, 170] and at("bud_t_x", nx) == [130, 0, 130], "échéance comptée le mois suivant : %s %s" % (at("bud_t_g", nx), at("bud_t_x", nx)))
    # ancien sens : la seule catégorie de départ compte comme une dépense
    a.js("""const [liv, cour] = arg; return D.Store.put({k: 'tx', id: 'tx_t_old', account: liv, date: D.today(), name: 'Ancien virement test', amount: -20, splits: [{to: cour, amount: -20, cat: 'cat_t_g'}], st: 'saisie', pay: 'virement'});""", [liv, cour]); a.wait(400)
    check(at("bud_t_g") == [20, 20, 0], "virement avec la seule catégorie de départ : %s" % at("bud_t_g"))
    check(a.js("return D.flows(arg, D.today().slice(0, 8) + '01', D.addDays(D.today(), 40)).exp;", liv) == round(fl0 + 20, 2), "l'ancien virement catégorisé doit rester compté dans les dépenses")
    a.no_errors("virement à deux catégories")
    a.close()


@test
def alimenter_plusieurs_budgets(br, url):
    """v71 : arrivée d'un virement répartie entre plusieurs budgets (dernière part = le reste, total vérifié) ; revenu qui « alimente le budget » (ajouté au montant, reste un revenu dans les Analyses), choix repris de la dernière fois pour le même libellé (fiche et +) ; revenu réparti, chaque part avec son choix ; échéance qui alimente chaque mois."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv, cour = a.acc_id("Livret"), a.acc_id("Courant")
    norm = lambda x: x.replace(" ", " ").replace("\xa0", " ")
    a.js("""const [liv, cour] = arg, m0 = D.today().slice(0, 8) + '01';
      return D.Store.bulk([['put', {k: 'cat', id: 'cat_t_g', name: 'Cadeaux test', type: 'dep', parent: null}], ['put', {k: 'cat', id: 'cat_t_x', name: 'Extra test', type: 'both', parent: null}], ['put', {k: 'cat', id: 'cat_t_l', name: 'Loisirs test', type: 'both', parent: null}],
      ['put', {k: 'bdg', id: 'bdg_t_g', name: 'Cadeaux B', accounts: [liv], hidden: false, order: 31}], ['put', {k: 'bdg', id: 'bdg_t_x', name: 'Extra B', accounts: [cour], hidden: false, order: 32}], ['put', {k: 'bdg', id: 'bdg_t_l', name: 'Loisirs B', accounts: [cour], hidden: false, order: 33}],
      ['put', {k: 'bud', id: 'bud_t_g', budget: 'bdg_t_g', cat: 'cat_t_g', amount: 200, income: false, start: m0, end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}],
      ['put', {k: 'bud', id: 'bud_t_x', budget: 'bdg_t_x', cat: 'cat_t_x', amount: 100, income: false, start: m0, end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}],
      ['put', {k: 'bud', id: 'bud_t_l', budget: 'bdg_t_l', cat: 'cat_t_l', amount: 100, income: false, start: m0, end: null, dur: {n: 1, u: 'm'}, carry: false, hist: []}],
      ['put', {k: 'tx', id: 'tx_t_x60', account: cour, date: D.today(), name: 'Sortie test', amount: -60, splits: [{amount: -60, cat: 'cat_t_x'}], st: 'pointee', pay: 'cb'}]]);""", [liv, cour]); a.wait(400)
    at = lambda l, d=None: a.js("const x = D.lineAt(D.lineById(arg[0]), arg[1] || D.today()); return x && [x.bud, x.spent, x.rest];", [l, d])
    k = a.js("return D.today().slice(0, 7);")
    inc = lambda: a.js("return D.flows(arg, D.today().slice(0, 8) + '01', D.addDays(D.today(), 40)).inc;", cour)
    pick = lambda sh, sel, name: (sh.locator(sel).click(), a.wait(300), sh.locator(".frow-grid .catbtn", has_text=name).first.click(), a.wait(200))
    # --- virement réparti à l'arrivée
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Virement").click(); a.wait(200)
    sh.locator("#op-amt").fill("150"); sh.locator("#op-name").fill("Virement réparti test")
    sh.locator("#op-acc").select_option(label="Livret"); a.wait(150)
    sh.locator("#op-to").select_option(label="Courant"); a.wait(150)
    pick(sh, "#op-cat", "Cadeaux test")
    sh.locator("button", has_text="Répartir entre plusieurs budgets").click(); a.wait(250)
    check(sh.locator(".fpart").count() == 2, "deux parts à l'arrivée attendues : %s" % sh.locator(".fpart").count())
    pick(sh, "#op-arr0", "Extra test")
    sh.locator(".fpart-in").nth(0).fill("100"); a.wait(150)
    pick(sh, "#op-arr1", "Loisirs test")
    fx = [norm(x) for x in sh.locator(".fpart-fx").all_inner_texts()]
    check(norm(sh.locator(".fpill").inner_text()) == "Tout est réparti" and fx == ["il reste 40 € → 140 €", "il reste 100 € → 150 €"], "parts : %s / %s" % (sh.locator(".fpill").inner_text(), fx))
    sh.locator(".btn.pri").last.click(); a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Virement réparti test');")
    check(t and t["splits"] == [{"to": cour, "amount": -150, "cat": "cat_t_g", "arr": [{"cat": "cat_t_x", "amount": 100}, {"cat": "cat_t_l", "amount": 50}]}], "virement réparti : %s" % (t and t["splits"]))
    check(at("bud_t_g") == [50, 0, 50] and at("bud_t_x") == [200, 60, 140] and at("bud_t_l") == [150, 0, 150], "budgets après le virement réparti : %s %s %s" % (at("bud_t_g"), at("bud_t_x"), at("bud_t_l")))
    # total faux : refusé
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Virement").click(); a.wait(200)
    sh.locator("#op-amt").fill("150"); sh.locator("#op-acc").select_option(label="Livret"); sh.locator("#op-to").select_option(label="Courant"); a.wait(150)
    sh.locator("button", has_text="Répartir entre plusieurs budgets").click(); a.wait(250)
    pick(sh, "#op-arr0", "Extra test"); pick(sh, "#op-arr1", "Loisirs test")
    sh.locator(".fpart-in").nth(0).fill("100"); sh.locator(".fpart-in").nth(1).fill("100"); a.wait(150)
    check("50,00 € de trop" in norm(sh.locator(".fpill").inner_text()), "écart non signalé : %r" % sh.locator(".fpill").inner_text())
    sh.locator(".btn.pri").last.click(); a.wait(400)
    check("La répartition fait" in norm(sh.inner_text()), "un total faux doit être refusé")
    a.js("D.SHEET.close()"); a.wait(300)
    # --- revenu qui alimente le budget
    i0 = inc()
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Revenu").click(); a.wait(200)
    sh.locator("#op-amt").fill("80"); sh.locator("#op-name").fill("Vente test")
    sh.locator("#op-acc").select_option(label="Courant"); a.wait(150)
    pick(sh, "#op-cat", "Extra test")
    txt = norm(sh.locator(".fmode").inner_text())
    check("Pour le budget Extra B" in txt and "Reste un revenu" in txt and "Rembourse une dépense" in txt and "Alimente le budget" in txt and sh.locator('.fmode-o[aria-pressed="true"]').inner_text().startswith("Reste un revenu"), "choix du revenu : %r" % txt)
    sh.locator(".fmode-o", has_text="Alimente le budget").click(); a.wait(200)
    check("140 € → 220 €" in norm(sh.locator(".ffx").last.inner_text()), "effet du revenu : %r" % sh.locator(".ffx").last.inner_text())
    sh.locator(".btn.pri").last.click(); a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Vente test');")
    check(t and t["splits"][0].get("feed") is True and not t["splits"][0].get("refund"), "revenu enregistré : %s" % (t and t["splits"]))
    check(at("bud_t_x") == [280, 60, 220], "budget alimenté : %s" % at("bud_t_x"))
    check(round(inc() - i0, 2) == 80, "le revenu doit rester un revenu dans les Analyses : %s → %s" % (i0, inc()))
    # écran du budget
    a.js("D.NAV.push({v: 'budget', id: 'bdg_t_x'})"); a.wait(600)
    body = norm(pg.locator("main").last.inner_text())
    check("Reçus de " in body and "dont 180 € reçus" in body and "revenu qui alimente le budget" in body and "Virement réparti test" in body and "+100,00 €" in body and "+80,00 €" in body, "écran du budget : %r" % body[:700])
    # même libellé : le choix revient tout seul (fiche, puis +)
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Revenu").click(); a.wait(200)
    sh.locator("#op-amt").fill("20"); sh.locator("#op-name").fill("Vente test"); sh.locator("#op-acc").select_option(label="Courant"); a.wait(150)
    pick(sh, "#op-cat", "Extra test")
    check(sh.locator('.fmode-o[aria-pressed="true"]').inner_text().startswith("Alimente le budget"), "le dernier choix doit être repris : %r" % sh.locator('.fmode-o[aria-pressed="true"]').inner_text())
    sh.locator(".btn.pri").last.click(); a.wait(600)
    check(at("bud_t_x") == [300, 60, 240], "2e revenu : %s" % at("bud_t_x"))
    # --- revenu réparti : un choix par part
    a.js("D.SHEET.open({type: 'op', kind: 'tx'})"); a.wait(500)
    sh = pg.locator(".sheet").last
    sh.locator(".famt .seg button", has_text="Revenu").click(); a.wait(200)
    sh.locator("#op-amt").fill("120"); sh.locator("#op-name").fill("Vente répartie test"); sh.locator("#op-acc").select_option(label="Courant"); a.wait(150)
    sh.locator("button", has_text="Répartir sur plusieurs catégories").click(); a.wait(300)
    sh.locator(".split .selbtn").nth(0).click(); a.wait(300); sh.locator(".catbtn", has_text="Extra test").first.click(); a.wait(200)
    sh.locator(".split .selbtn").nth(1).click(); a.wait(300); sh.locator(".catbtn", has_text="Loisirs test").first.click(); a.wait(200)
    amts = sh.locator('[aria-label="Montant de la part"]'); amts.nth(0).fill("80"); amts.nth(1).fill("40"); a.wait(150)
    check(sh.locator(".fmode-s").count() == 2, "choix par part absent : %s" % sh.locator(".fmode-s").count())
    sh.locator(".fmode-s").nth(0).select_option("feed"); sh.locator(".fmode-s").nth(1).select_option("refund"); a.wait(150)
    sh.locator(".btn.pri").last.click(); a.wait(600)
    t = a.js("return Object.values(D.A().tx).find(t => t.name === 'Vente répartie test');")
    sp = t and sorted([(x["cat"], x["amount"], bool(x.get("feed")), bool(x.get("refund"))) for x in t["splits"]])
    check(sp == [("cat_t_l", 40, False, True), ("cat_t_x", 80, True, False)], "parts du revenu : %s" % sp)
    check(at("bud_t_x")[2] == 320 and at("bud_t_l")[2] == 190, "budgets après le revenu réparti : %s %s" % (at("bud_t_x"), at("bud_t_l")))
    # --- échéance qui alimente chaque mois
    a.js("""return D.Store.put({k: 'sch', id: 'sch_t_feed', account: arg, name: 'Rentrée test', amount: 50, splits: [{cat: 'cat_t_l', amount: 50, feed: true}], pay: 'virement', freq: {n: 1, u: 'm'}, next: D.addDays(D.today(), 9), anchor: Number(D.addDays(D.today(), 9).slice(8)), start: D.addDays(D.today(), 9), end: null, left: null, auto: false, skips: []});""", cour); a.wait(400)
    nx = a.js("return D.addDays(D.today().slice(0, 8) + '01', 45);")
    check(at("bud_t_l")[0] == 200 and at("bud_t_l", nx)[0] == 150, "échéance qui alimente : %s %s" % (at("bud_t_l"), at("bud_t_l", nx)))
    a.no_errors("alimenter plusieurs budgets")
    a.close()


# ---------------------------------------------------------------- vrai fichier iCompta (facultatif, reste sur la machine)
def real_truth(path, dates):
    db = sqlite3.connect(path)
    names = {r[0]: r[1].strip() for r in db.execute("select ID, name from ICAccount where class='ICAccount'")}
    # montant d'une opération comme iCompta : le sien si « useSumOfSplits » vaut 0, sinon la somme de ses lignes
    q = ('select sum(case when t.useSumOfSplits = 0 and t.amount is not null and t.amount != "" then t.amount '
         'else (select coalesce(sum(s.amount), 0) from ICTransactionSplit s where s."transaction" = t.ID) end) '
         'from ICTransaction t where t.account=? and t.date<=? and t.status!="ICTransactionStatus.CanceledStatus"')
    return {nm: [round(db.execute(q, (aid, d)).fetchone()[0] or 0, 2) for d in dates] for aid, nm in names.items()}


@test
def ventilation_categorie_cinquante(br, url):
    """v72 + v75 : catégorie d'une part virement (pastille + grille) ; moitiés 50/50 non modifiables dans leurs lignes ; réenregistrer une ligne 50/50
    ne double rien ; la ligne suit la dépense ouverte par-dessus."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j, co = a.acc_id("Joint"), a.acc_id("Courant")
    cs = a.js("return D.cats().filter(c => c.type !== 'rev').slice(0, 3).map(c => [c.id, c.name]);")
    # 1. part virement d'une ventilation : pastille de catégorie
    a.js("""const [co, j, c] = arg; D.Store.put({k: 'tx', id: 'tx_v72_mix', account: co, date: '2026-11-20', name: 'Virement mixte', amount: -50, splits: [{to: j, amount: -30}, {cat: c, amount: -20}], st: 'saisie'});""", [co, j, cs[1][0]])
    a.wait(400)
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx.tx_v72_mix});")
    a.wait(600)
    sh = a.pg.locator(".sheet").last
    sh.locator(".fpchip").first.click()
    a.wait(300)
    check(sh.locator(".fpgrid").count() == 1, "la pastille n'ouvre pas la grille des catégories")
    sh.locator('.fpgrid .catbtn:has-text("%s")' % cs[0][1]).first.click()
    a.wait(300)
    check(cs[0][1] in sh.locator(".fpchip").first.inner_text(), "catégorie choisie absente de la pastille")
    sh.locator('button:has-text("Enregistrer")').last.click()
    a.wait(800)
    parts = a.js("return D.A().tx.tx_v72_mix.splits.map(s => [s.amount, s.cat || null, s.to || null]);")
    check(parts == [[-30, cs[0][0], j], [-20, cs[1][0], None]], "ventilation enregistrée : %s" % parts)
    # 2. ligne 50/50 : bloc non modifiable, réenregistrée sans doublon
    a.js("""const [j, c] = arg; D.Store.put({k: 'tx', id: 'tx_v72_a', account: j, date: '2026-11-12', name: 'Pizzeria', amount: -43, splits: [{amount: -43, cat: c}], st: 'saisie', half: true});""", [j, cs[1][0]])
    a.wait(500)
    for lid in ["tx_h50_2026-11", "tx_h50m_2026-11"]:
        a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]});", lid)
        a.wait(600)
        sh = a.pg.locator(".sheet").last
        check(sh.locator(".fhalf").count() == 1 and sh.locator(".fhalf-r").count() == 1 and "Pizzeria" in sh.locator(".fhalf").inner_text(), "bloc 50/50 de %s : %s" % (lid, sh.inner_text()[:200]))
        check(sh.locator('[aria-label="Montant de la part"]').count() == 0, "moitié modifiable dans %s" % lid)
        check("Équilibrée" in sh.inner_text(), "ventilation pas équilibrée à l'ouverture de %s" % lid)
        if lid.startswith("tx_h50m"):
            check("La moitié de Claire" in sh.locator(".fhalf").inner_text(), "bloc de Claire : %s" % sh.locator(".fhalf").inner_text())
        else:
            a.pg.screenshot(path=os.path.join(OUT, "ventilation-categorie-50-50.png"))
        sh.locator('button:has-text("Enregistrer")').last.click()
        a.wait(800)
    check([x[3] for x in h50(a, "2026-11")] == [-21.5, 21.5], "lignes réenregistrées : %s" % h50(a, "2026-11"))
    check(a.js("return Object.values(D.A().tx).filter(t => t.h50).length;") == 2, "lignes 50/50 en double")
    # 3. la ligne ouvre la dépense par-dessus ; la dépense change, la ligne suit
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx['tx_h50_2026-11']});")
    a.wait(600)
    a.pg.locator(".sheet").last.locator(".fhalf-o").first.click()
    a.wait(500)
    check(a.pg.locator(".sheet").count() == 2 and a.pg.locator(".sheet").last.locator("#op-name").input_value() == "Pizzeria", "la ligne 50/50 n'ouvre pas la dépense d'origine")
    a.js("D.Store.put({...D.A().tx.tx_v72_a, amount: -60, splits: [{amount: -60, cat: arg}]});", cs[2][0])
    a.pg.locator(".sheet").last.locator('button:has-text("Annuler")').first.click()
    a.wait(500)
    a.pg.locator(".sheet").last.locator('button:has-text("Enregistrer")').last.click()
    a.wait(800)
    check([x[3] for x in h50(a, "2026-11")] == [-30, 30], "après changement de la dépense : %s" % h50(a, "2026-11"))
    a.no_errors("ventilation et 50/50")
    a.close()


@test
def cinquante_cinquante_date(br, url):
    """v73 + v75 : date du remboursement 50/50 réglable ; les lignes de la dépense suivent la date, et comptent dans les budgets du mois de la dépense."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j, co = a.acc_id("Joint"), a.acc_id("Courant")
    lo = a.js("return D.cats().find(c => c.name === 'Loisirs').id;")
    a.js("""const [co, c] = arg; D.Store.bulk([['put', {k: 'bdg', id: 'bdg_v75', name: 'Sorties', accounts: [co], color: '#2F6FED', hidden: false, order: 9, noCards: false, start: '2026-09-01', end: null}],
      ['put', {k: 'bud', id: 'bud_v75', budget: 'bdg_v75', cat: c, amount: 100, income: false, start: '2026-09-01', end: null, dur: {n: 1, u: 'm'}, carry: false, hist: [], ov: {}}]]);""", [co, lo])
    a.js("""const [j, c] = arg; D.Store.put({k: 'tx', id: 'tx_v73', account: j, date: '2026-11-12', name: 'Cinéma test', amount: -40, splits: [{amount: -40, cat: null}], st: 'saisie', half: true, halfCat: {me: {0: c}}});""", [j, lo])
    a.wait(600)
    b0 = base29(a)

    def spent():
        return a.js("return ['2026-11-15', '2026-12-15'].map(d => D.lineAt(D.A().bud.bud_v75, d).act);")  # ligne prévue : « à venir » dans le budget

    def dates():
        return a.js("return ['tx_h50_2026-11', 'tx_h50m_2026-11'].map(x => [D.A().tx[x]?.date, (D.A().tx[x]?.splits || []).map(s => s.bm || 0)]);")
    check(dates() == [["2026-11-29", [0]], ["2026-11-29", [0]]], "départ : %s" % dates())
    check(spent() == [20, 0], "ta moitié dans le budget du Courant : %s" % spent())

    def setting(seg, day=None):
        a.js("D.SHEET.open({type: 'half'});")
        a.wait(500)
        sh = a.pg.locator(".sheet").last
        sh.locator('.seg button:has-text("%s")' % seg).click()
        a.wait(200)
        if day:
            sh.locator("#hs-d").select_option(day)
            a.wait(200)
        when = sh.locator("#hs-when").inner_text() if sh.locator("#hs-when").count() else ""
        a.pg.screenshot(path=os.path.join(OUT, "cinquante-date-%s.png" % (day or "fin")))
        sh.locator("button.btn.pri").click()
        a.wait(900)
        return when
    when = setting("Mois suivant", "1")
    check("Novembre sera remboursé le 1er déc." in when and "le 1er de chaque mois" in when, "aperçu de la date : %s" % when)
    hd = a.js("return [D.halfDate('2026-10'), D.halfDate('2026-11'), D.halfDate('2027-01')];")
    check(hd == ["2026-10-30", "2026-12-01", "2027-02-01"], "dates du 50/50 : %s" % hd)
    check(dates() == [["2026-12-01", [-1]], ["2026-12-01", [-1]]], "lignes le 1er déc. : %s" % dates())
    check(spent() == [20, 0], "remboursée en décembre, comptée en novembre : %s" % spent())
    setting("Mois suivant", "5")
    check(dates() == [["2026-12-05", [-1]], ["2026-12-05", [-1]]], "jour 5 : %s" % dates())
    when = setting("Avant-dernier jour")
    check("le 29 nov." in when, "retour à l'avant-dernier jour : %s" % when)
    check(dates() == [["2026-11-29", [0]], ["2026-11-29", [0]]], "retour au 29 nov. : %s" % dates())
    check(base29(a) == b0, "opérations habituelles touchées : %s" % base29(a))
    a.no_errors("date du 50/50")
    a.close()


@test
def cinquante_cinquante_categories_choisies(br, url):
    """v74 : aucune catégorie d'office pour les moitiés 50/50 ; l'utilisateur choisit celle de sa moitié et celle de la partenaire, chacune de son côté, et elles restent."""
    a = App(br, url)
    a.import_ic(FICTIF)
    j = a.acc_id("Joint")
    cs = a.js("return D.cats().filter(c => c.type !== 'rev').slice(0, 3).map(c => [c.id, c.name]);")
    a.js("""const [j, c] = arg; D.Store.put({k: 'tx', id: 'tx_v74', account: j, date: '2026-11-12', name: 'Pizzeria', amount: -43, splits: [{amount: -43, cat: c}], st: 'saisie', half: true});""", [j, cs[0][0]])
    a.wait(500)

    def cats():
        return a.js("""return ['tx_h50_2026-11', 'tx_h50m_2026-11'].map(x => D.A().tx[x].splits.filter(s => s.hf).map(s => [s.cat || null, !!s.refund]));""")
    check(cats() == [[[None, False]], [[None, False]]], "catégories d'office : %s" % cats())
    # ta moitié : « Comme la dépense »
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx['tx_h50_2026-11']});")
    a.wait(600)
    sh = a.pg.locator(".sheet").last
    sh.locator(".fhalf .fpchip").first.click()
    a.wait(300)
    check(sh.locator('.fhalf button:has-text("Comme la dépense")').count() == 1, "raccourci « Comme la dépense » absent")
    sh.locator('.fhalf button:has-text("Comme la dépense")').click()
    a.wait(300)
    a.pg.screenshot(path=os.path.join(OUT, "cinquante-categories-choisies.png"))
    sh.locator('button:has-text("Enregistrer")').last.click()
    a.wait(800)
    check(cats() == [[[cs[0][0], False]], [[None, False]]], "ta moitié : %s" % cats())
    # la moitié de Claire : une autre catégorie, choisie dans la grille
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx['tx_h50m_2026-11']});")
    a.wait(600)
    sh = a.pg.locator(".sheet").last
    sh.locator(".fhalf .fpchip").first.click()
    a.wait(300)
    sh.locator(".fhalf .fpgrid .catbtn:has-text('%s')" % cs[1][1]).first.click()
    a.wait(300)
    sh.locator('button:has-text("Enregistrer")').last.click()
    a.wait(800)
    check(cats() == [[[cs[0][0], False]], [[cs[1][0], True]]], "moitié de Claire : %s" % cats())
    hc = a.js("return D.A().tx.tx_v74.halfCat;")
    check(hc == {"me": {"0": cs[0][0]}, "her": {"0": cs[1][0]}}, "choix gardés sur la dépense : %s" % hc)
    # la dépense change (montant, catégorie) : les choix restent, les montants suivent
    a.js("D.Store.put({...D.A().tx.tx_v74, amount: -60, splits: [{amount: -60, cat: arg}]});", cs[2][0])
    a.wait(600)
    check(cats() == [[[cs[0][0], False]], [[cs[1][0], True]]], "après changement de la dépense : %s" % cats())
    amts = [x[3] for x in h50(a, "2026-11")]
    check(amts == [-30, 30], "montants des moitiés : %s" % amts)
    # même choix depuis la dépense : sous « Remboursement 50/50 », ta moitié et celle de Claire
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx.tx_v74});")
    a.wait(600)
    sh = a.pg.locator(".sheet").last
    chips = sh.locator(".fhcat .fpchip")
    check(chips.count() == 2 and cs[0][1] in chips.nth(0).inner_text() and cs[1][1] in chips.nth(1).inner_text(), "choix affichés dans la dépense : %s" % sh.locator(".fhcat").inner_text() if sh.locator(".fhcat").count() else "pas de choix dans la dépense")
    chips.nth(0).click()
    a.wait(300)
    sh.locator(".fhcat .fpgrid .catbtn:has-text('%s')" % cs[2][1]).first.click()
    a.wait(300)
    a.pg.screenshot(path=os.path.join(OUT, "cinquante-categories-depense.png"))
    sh.locator('button:has-text("Enregistrer")').last.click()
    a.wait(900)
    check(cats() == [[[cs[2][0], False]], [[cs[1][0], True]]], "choix changé depuis la dépense : %s" % cats())
    # la ligne de Claire créée par Pécule s'appelle « Claire (50/50) »
    a.js("D.Store.put({k: 'tx', id: 'tx_v74_dec', account: arg, date: '2026-12-08', name: 'Cadeau', amount: -50, splits: [{amount: -50, cat: null}], st: 'saisie', half: true});", j)
    a.wait(500)
    nm = [(h50(a, "2026-12")[1] or [None] * 3)[2]]
    check(nm == ["Claire (50/50)"], "nom de la ligne de Claire : %s" % nm)
    # une seule fois : les 50/50 déjà saisis avant la v74 gardent leur catégorie
    a.js("const [j, c] = arg; D.Store.bulk([['put', {...D.S(), k: 'set', id: 'set_main', halfCatMig: false}], ['put', {k: 'tx', id: 'tx_v74_old', account: j, date: '2026-11-14', name: 'Ancien', amount: -20, splits: [{amount: -20, cat: c}], st: 'saisie', half: true}]]);", [j, cs[0][0]])
    a.wait(800)
    mig = a.js("return [D.A().tx.tx_v74_old.halfCat, !!D.S().halfCatMig, D.A().tx.tx_v74.halfCat.me['0']];")
    check(mig == [{"me": {"0": cs[0][0]}, "her": {"0": cs[0][0]}}, True, cs[2][0]], "reprise des anciens 50/50 : %s" % mig)
    a.no_errors("catégories 50/50 choisies")
    a.close()


def wz_start(a, kind, name):
    """v98 : nouveau compte pas à pas, étapes 1 et 2 (le type, puis le nom)."""
    a.js("D.SHEET.open({type: 'acc'});")
    a.wait(400)
    a.pg.locator(".wz-tile", has_text=kind).first.click()
    a.wait(250)
    a.pg.fill("#wz-name", name)
    wz_go(a)


def wz_go(a, t="Continuer"):
    a.pg.locator(".wz .wgo", has_text=t).click()
    a.wait(450)


def wz_chip(a, grp, t):
    a.pg.locator('.wz [aria-label="%s"] .chip' % grp, has_text=t).first.click()
    a.wait(150)


@test
def creation_compte_pas_a_pas(br, url):
    """v98 (maquette C « pas à pas ») : nouveau compte en étapes (type, nom et couleur, solde à la date choisie, découvert autorisé) ;
    la fiche montre « Solde au <date choisie> » ; carte à débit immédiat : un achat saisi sur la carte va sur son compte (viaCard),
    la carte n'a pas de solde, sa page liste ses achats, plafond prévenu à 80 % ; découvert autorisé dépassé : prévenu."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    a.js("D.SHEET.open({type: 'acc'});")
    a.wait(400)
    tiles = [x.split("\n")[0] for x in pg.locator(".wz-tile").all_inner_texts()]
    check(tiles == ["Compte courant", "Carte", "Épargne", "Espèces", "Prêt", "Compte joint"], "étape 1 : %s" % tiles)
    check("Étape 1" in pg.inner_text(".wz") and pg.locator(".wz-dots i").count() == 3, "points d'étape")
    pg.locator(".wz-tile", has_text="Compte courant").click()
    a.wait(250)
    check(pg.input_value("#wz-name") == "Compte courant" and "Aperçu" in pg.inner_text(".wz"), "étape 2 : %s" % pg.inner_text(".wz")[:200])
    pg.fill("#wz-name", "")
    wz_go(a)
    check(pg.locator(".wz [role=alert]").count() == 1, "nom vide accepté")
    pg.fill("#wz-name", "Banque test")
    wz_go(a)
    txt = pg.inner_text(".wz")
    check("Combien dessus ?" in txt and "À quelle date ?" in txt and "Fin octobre" in txt and "31 oct" not in txt, "étape 3 : %s" % txt[:300])
    pg.fill("#wz-amt", "1250")
    wz_chip(a, "Date du solde", "Fin octobre")
    wz_chip(a, "Découvert autorisé", "500")
    wz_go(a, "Créer le compte")
    b = a.js("return Object.values(D.A().acc).find(x => x.name === 'Banque test');")
    check(b and b["type"] == "courant" and b["initial"] == 1250 and b["balDate"] == "2026-10-31" and b["overdraft"] == 500 and not b.get("joint"), "compte créé : %s" % b)
    check(a.js("return D.balance(arg);", b["id"]) == 1250, "solde du compte créé")
    # la fiche : « Solde au 31 oct. » (la date choisie), autre date → le solde à cette date
    a.js("D.Store.put({k: 'tx', id: 'tx_v98a', account: arg, date: '2026-11-05', name: 'Essai', amount: -50, splits: [{cat: null, amount: -50}], st: 'saisie'});", b["id"])
    a.js("D.SHEET.open({type: 'acc', id: arg});", b["id"])
    a.wait(500)
    lab = pg.inner_text('.sheet label[for="ac-i"]')
    check("Solde au 31 oct." in lab and pg.input_value("#ac-i") == "1250", "fiche : %s / %s" % (lab, pg.input_value("#ac-i")))
    pg.locator('.sheet [aria-label="Date du solde"] .chip', has_text="Aujourd").click()
    a.wait(200)
    check("11 nov." in pg.inner_text('.sheet label[for="ac-i"]') and pg.input_value("#ac-i") == "1200" and not pg.locator(".sheet .banner[role=status]").count(), "fiche, date d'aujourd'hui : %s" % pg.input_value("#ac-i"))
    pg.fill("#ac-i", "1180")
    a.wait(200)
    check("passera de" in pg.inner_text(".sheet .banner[role=status]"), "avertissement du nouveau solde")
    pg.locator('.sheet button.link:has-text("Enregistrer")').first.click()
    a.wait(400)
    b = a.js("return D.A().acc[arg];", b["id"])
    check(b["balDate"] == "2026-11-11" and a.js("return D.balance(arg);", b["id"]) == 1180, "solde au 11 nov. : %s" % b)
    # carte à débit immédiat sur ce compte, plafond 1 500 €
    wz_start(a, "Carte", "Carte imm")
    pg.locator(".wz-wide", has_text="Débit immédiat").click()
    wz_chip(a, "Débitée sur", "Banque test")
    wz_go(a)
    check("sans solde à part" in pg.inner_text(".wz") and "Banque test" in pg.inner_text(".wz"), "étape 4 immédiate : %s" % pg.inner_text(".wz")[:300])
    wz_chip(a, "Plafond de paiement", "1 500")
    wz_go(a, "Créer la carte")
    c = a.js("return Object.values(D.A().acc).find(x => x.name === 'Carte imm');")
    check(c and c["imm"] and c["linked"] == b["id"] and c["limit"] == 1500 and not c.get("debitDay") and c["initial"] == 0, "carte créée : %s" % c)
    qk_open(a)
    qk_type(a, "cb Carte imm 1300 boulangerie")
    pg.click(".wgo")
    a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(x => x.viaCard === arg);", c["id"])
    check(t and t["account"] == b["id"] and t["amount"] == -1300, "achat sur la carte : %s" % t)
    check(a.js("return D.balance(arg);", c["id"]) == 0 and a.js("return D.balance(arg);", b["id"]) == -120, "soldes après l'achat")
    titles = a.js("return D.healthChecksAll().map(x => x.title);")
    check(any("Carte imm : 87 % du plafond" in x for x in titles), "plafond de la carte : %s" % titles)
    check(any("Banque test" in x and "découvert" in x for x in titles) is False, "découvert prévenu trop tôt : %s" % titles)
    a.js("D.Store.put({k: 'tx', id: 'tx_v98b', account: arg, date: '2026-11-11', name: 'Gros achat', amount: -500, splits: [{cat: null, amount: -500}], st: 'saisie'});", b["id"])
    titles = a.js("return D.healthChecksAll().map(x => x.title);")
    check(any("Banque test dépasse ton découvert autorisé" in x for x in titles), "découvert dépassé : %s" % titles)
    # la page de la carte : le total du mois, le plafond, l'achat
    a.js("D.NAV.push({v: 'acc', id: arg});", c["id"])
    a.wait(500)
    m = pg.inner_text("main")
    check("Achats de novembre" in m and "1 300,00" in m.replace(" ", " ").replace(" ", " ") and "Débit immédiat sur Banque test" in m and "Plafond sur 30 jours" in m and "Boulangerie" in m, "page de la carte : %s" % m[:400])
    # l'achat ouvert puis enregistré reste « sur la carte » ; choisir un autre compte le retire de la carte
    a.js("D.SHEET.open({type: 'op', kind: 'tx', src: D.A().tx[arg]});", t["id"])
    a.wait(500)
    pg.locator('.sheet button.link:has-text("Enregistrer")').first.click()
    a.wait(400)
    t2 = a.js("return D.A().tx[arg];", t["id"])
    check(t2["viaCard"] == c["id"] and t2["account"] == b["id"], "achat réenregistré : %s" % t2)
    a.no_errors("création pas à pas")
    a.close()


@test
def creation_options(br, url):
    """v98 : options proposées à la création, chacune choisie d'un toucher : livret (taux, plafond Livret A, objectif → barre sur sa vignette,
    plafond dépassé prévenu), porte-monnaie (« vers Porte-monnaie » proposé après « retrait »), carte à débit différé (jour du débit, déjà payé),
    prêt (mensualité calculée, payé depuis), compte joint (avec qui, sans partage : pas de 50/50)."""
    a = App(br, url, dark=True)
    a.import_ic(FICTIF)
    pg = a.pg
    cur = a.acc_id("Courant")
    # livret
    wz_start(a, "Épargne", "Livret test")
    pg.fill("#wz-amt", "23000")
    pg.fill("#wz-rate", "2,4")
    wz_chip(a, "Plafond", "Livret A")
    wz_chip(a, "Objectif", "Montant")
    pg.fill("#wz-goal", "25000")
    wz_go(a, "Créer le livret")
    l = a.js("return Object.values(D.A().acc).find(x => x.name === 'Livret test');")
    check(l and l["type"] == "epargne" and l["cap"] == 22950 and l["goal"] == 25000 and l["rate"] == 2.4 and l["balDate"] == "2026-11-11", "livret : %s" % l)
    check(any("Livret test dépasse son plafond" in x for x in a.js("return D.healthChecksAll().map(x => x.title);")), "plafond du livret")
    pg.evaluate("location.hash = '#comptes'")
    a.js("D.NAV.push({v: 'accList'});")
    a.wait(600)
    tile = pg.locator(".atile", has_text="Livret test")
    check(tile.count() == 1 and "92 % de" in tile.inner_text() and tile.locator(".agoal").count() == 1, "vignette du livret : %s" % (tile.inner_text() if tile.count() else ""))
    # porte-monnaie
    wz_start(a, "Espèces", "Porte-monnaie")
    pg.fill("#wz-amt", "40")
    check("vers Porte-monnaie" in pg.inner_text(".wz"), "option des retraits")
    wz_go(a, "Créer le compte")
    pm = a.acc_id("Porte-monnaie")
    check(a.js("return D.A().acc[arg].cashSug;", pm) is True, "retraits proposés")
    qk_open(a)
    qk_type(a, "retrait 50")
    sg = pg.locator('.wiz [aria-label="Propositions"] .qk-sg', has_text="vers Porte-monnaie")
    check(sg.count() == 1, "« vers Porte-monnaie » après « retrait » : %s" % (pg.locator(".wiz .qk-sgb").inner_text() if pg.locator(".wiz .qk-sgb").count() else ""))
    sg.click()
    a.wait(300)
    pg.click(".wgo")
    a.wait(700)
    t = a.js("return Object.values(D.A().tx).find(x => x.amount === -50 && (x.splits || []).some(s => s.to === arg));", pm)
    check(t is not None and a.js("return D.balance(arg);", pm) == 90, "retrait vers le porte-monnaie : %s" % t)
    # carte à débit différé
    wz_start(a, "Carte", "Carte diff")
    wz_chip(a, "Débitée sur", "Courant")
    wz_go(a)
    wz_chip(a, "Jour du débit", "8")
    pg.fill("#wz-amt", "85")
    check("le 8 déc." in pg.inner_text(".wz"), "aperçu du débit : %s" % pg.inner_text(".wz")[-200:])
    wz_go(a, "Créer la carte")
    d = a.js("return Object.values(D.A().acc).find(x => x.name === 'Carte diff');")
    check(d and not d.get("imm") and d["debitDay"] == 8 and d["initial"] == -85 and d["initDebit"] == "2026-12-08" and d["linked"] == cur, "carte différée : %s" % d)
    check(a.js("return D.occurrences('2026-12-31').some(o => o.card === arg && o.date === '2026-12-08');", d["id"]), "débit de la carte préparé")
    # prêt
    wz_start(a, "Prêt", "Prêt auto")
    pg.fill("#wz-amt", "12400")
    wz_go(a)
    check(pg.locator(".wz [role=alert]").count() == 1, "prêt sans mensualité accepté")
    pg.locator(".wz .chip", has_text="Calculer").click()
    pg.fill("#wz-lr", "3,2")
    pg.fill("#wz-ln", "48")
    pg.fill("#wz-li", "12")
    a.wait(150)
    pg.locator(".wz .btn", has_text="Mettre").click()
    a.wait(150)
    check(pg.input_value("#wz-pay") == "287,56", "mensualité calculée : %s" % pg.input_value("#wz-pay"))
    wz_chip(a, "Payé depuis", "Courant")
    wz_go(a)
    wz_go(a, "Créer le prêt")
    p = a.js("return Object.values(D.A().acc).find(x => x.name === 'Prêt auto');")
    check(p and p["initial"] == -12400 and p["loan"]["payment"] == 287.56 and p["loan"]["from"] == cur and p["loan"]["first"] == "2026-12-05" and p["loan"]["n"] == 48, "prêt : %s" % p)
    # compte joint sans partage
    wz_start(a, "Compte joint", "Joint test")
    pg.fill("#wz-who", "Alex")
    pg.locator(".wz-wide", has_text="Pas de partage").click()
    wz_go(a)
    pg.fill("#wz-amt", "300")
    wz_go(a, "Créer le compte")
    j = a.js("return Object.values(D.A().acc).find(x => x.name === 'Joint test');")
    check(j and j["duo"] and not j["joint"] and j["partner"] == "Alex" and j["share"] == "none", "compte joint : %s" % j)
    check(not pg.locator(".sheet").count(), "réglage du prorata ouvert sans prorata")
    a.no_errors("options de création")
    a.close()


@test
def creation_budget_pas_a_pas(br, url):
    """v98 (maquette C) : nouveau budget en 3 étapes : pour quoi (tuiles des catégories les plus utilisées, « Toutes les catégories »),
    combien (par mois / semaine / an / une seule fois, ce qui reste, me prévenir), sur quels comptes et à partir de quand, avec un aperçu ;
    « me prévenir à 80 % » : prévenu quand une ligne y arrive."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    cur = a.acc_id("Courant")
    a.js("D.SHEET.open({type: 'bdg'});")
    a.wait(400)
    tiles = [x.split("\n") for x in pg.locator(".wz-tile").all_inner_texts()]
    check(len(tiles) == 6 and tiles[0][-1] == "le plus utilisé" and tiles[-1][0] == "Toutes les catégories", "étape 1 : %s" % tiles)
    first, second = tiles[0][0], tiles[1][0]
    wz_go(a)
    check(pg.locator(".wz [role=alert]").count() == 1, "budget sans catégorie accepté")
    pg.locator(".wz-tile", has_text=first).first.click()
    pg.locator(".wz-tile", has_text=second).first.click()
    wz_go(a)
    check(pg.locator(".wz .qk-amt").count() == 2, "un montant par catégorie")
    pg.fill("#wz-b0", "400")
    pg.fill("#wz-b1", "60")
    wz_chip(a, "Ce qui reste", "Gardé pour le mois suivant")
    wz_chip(a, "Me prévenir", "100")
    wz_go(a)
    wz_chip(a, "Comptes", "Courant")
    wz_chip(a, "Mois de départ", "Décembre")
    ap = pg.inner_text(".wz-ap")
    check(first + " et " + second in ap and "par mois · Courant · dès déc" in ap and "460" in ap, "aperçu : %s" % ap)
    wz_go(a, "Créer le budget")
    b = a.js("return D.budgets(true).find(x => x.name === arg);", first + " et " + second)
    check(b and b["warnAt"] == 100 and b["accounts"] == [cur] and b["start"] == "2026-12-01", "budget créé : %s" % b)
    ls = sorted(a.js("return D.linesOf(arg).map(l => [l.amount, l.carry, l.start, l.dur.u]);", b["id"]))
    check(ls == [[60, True, "2026-12-01", "m"], [400, True, "2026-12-01", "m"]], "lignes : %s" % ls)
    # une seule fois, ce mois-ci, prévenu à 80 %
    a.js("D.SHEET.open({type: 'bdg'});")
    a.wait(400)
    pg.locator(".wz-tile", has_text=first).first.click()
    wz_go(a)
    pg.fill("#wz-b0", "10")
    wz_chip(a, "Période", "une seule fois")
    check(not pg.locator('.wz [aria-label="Ce qui reste"]').count(), "« ce qui reste » pour une seule fois")
    wz_go(a)
    pg.fill("#wz-bn", "Essai unique")
    wz_go(a, "Créer le budget")
    b2 = a.js("return D.budgets(true).find(x => x.name === 'Essai unique');")
    l2 = a.js("return D.linesOf(arg)[0];", b2["id"])
    check(b2["warnAt"] == 80 and b2["start"] == "2026-11-01" and b2["end"] == "2026-11-30" and l2["end"] == "2026-11-30" and not l2["carry"], "budget unique : %s / %s" % (b2, l2))
    x = a.js("return D.lineAt(D.linesOf(arg)[0], D.today());", b2["id"])
    titles = a.js("return D.healthChecksAll().map(x => x.title);")
    if x["spent"] >= 8:
        check(any(first in t and "% du budget" in t for t in titles), "prévenu à 80 %% : %s" % titles)
    a.no_errors("budget pas à pas")
    a.close()


@test
def echeance_pas_a_pas(br, url):
    """v99 (maquette A) : nouvelle échéance en 4 étapes : le genre (dépense, revenu, virement), quoi et combien (catégories des échéances ; virement : depuis / vers, sans cartes),
    quand (payé avec, revient, quel jour, à partir de), jusqu'à quand + sauf en + aperçu (les 3 prochaines, par an) ; « Retour » garde les choix."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    carte, liv = a.acc_id("Carte Perso"), a.acc_id("Livret")
    go = lambda t="Continuer": (pg.locator(".wz .wgo", has_text=t).click(), a.wait(400))
    chip = lambda g, t: (pg.locator('.wz [aria-label="%s"] .chip' % g, has_text=t).first.click(), a.wait(150))
    a.js("D.SHEET.open({type: 'op', kind: 'sch'});")
    a.wait(500)
    wide = [x.split("\n")[0] for x in pg.locator(".wz-wide").all_inner_texts()]
    check(wide == ["Dépense", "Revenu", "Virement"] and pg.locator(".wz-dots i").count() == 4 and pg.locator(".sheet").count() == 0, "étape 1 : %s" % wide)
    pg.locator(".wz-wide", has_text="Dépense").click(); a.wait(300)
    go()
    check(pg.locator(".wz [role=alert]").count() == 1, "échéance sans montant acceptée")
    pg.fill("#sw-name", "Spotify test")
    pg.fill("#sw-amt", "11,99")
    c0 = pg.locator('.wz [aria-label="Catégorie"] .chip').first
    cname = c0.inner_text().strip()
    c0.click(); a.wait(150)
    go()
    chip("Payé avec", "Carte Perso")
    check(pg.locator('.wz [aria-label="Revient"] .chip.on').inner_text().strip() == "Chaque mois", "rythme par défaut")
    chip("Quel jour", "le 15")
    chip("À partir de", "Décembre")
    check("1re fois le 15 déc." in pg.inner_text(".wz"), "première fois : %s" % pg.inner_text(".wz")[-200:])
    go()
    chip("Jusqu'à quand", "Un nombre de fois")
    pg.fill("#sw-left", "10")
    pg.locator('.wz [aria-label="Mois sans prélèvement"] button', has_text="août").click(); a.wait(200)
    ap, kv = pg.inner_text(".wz-ap"), pg.inner_text(".wz-kv").replace("\u202f", " ").replace("\u00a0", " ")
    check("Le 15 du mois, sauf en août" in ap and "Spotify test" in ap and cname in ap and "Carte Perso" in ap, "aperçu : %s" % ap)
    check("mar. 15 déc. · ven. 15 janv. 2027 · lun. 15 févr. 2027" in kv and "131,89 € · 11 fois" in kv, "prochaines et par an : %s" % kv)
    pg.locator(".wz .qk-top .link", has_text="Retour").click(); a.wait(300)
    check(pg.locator('.wz [aria-label="Quel jour"] .chip.on').inner_text().strip() == "le 15" and pg.locator('.wz [aria-label="Payé avec"] .chip.on').inner_text().strip() == "Carte Perso", "« Retour » a perdu les choix")
    go()
    check(pg.input_value("#sw-left") == "10", "nombre de fois perdu")
    go("Créer l'échéance")
    sc = a.js("return Object.values(D.A().sch).find(x => x.name === 'Spotify test');")
    check(sc and sc["account"] == carte and sc["amount"] == -11.99 and sc["pay"] == "cb" and sc["freq"] == {"n": 1, "u": "m"} and sc["next"] == "2026-12-15" and sc["anchor"] == 15
          and sc["offM"] == [8] and sc["left"] == 10 and sc["start"] == "2026-12-15" and not sc["auto"], "échéance créée : %s" % sc)
    check(a.js("return D.A().cat[arg]?.name;", sc["splits"][0]["cat"]) == cname, "catégorie")
    # revenu, chaque année
    a.js("D.SHEET.open({type: 'op', kind: 'sch'});"); a.wait(500)
    pg.locator(".wz-wide", has_text="Revenu").click(); a.wait(300)
    check("D'où vient cet argent ?" in pg.inner_text(".wz"), "question du revenu")
    pg.fill("#sw-name", "Prime test"); pg.fill("#sw-amt", "500")
    go()
    check("Reçu sur" in pg.inner_text(".wz"), "« Reçu sur »")
    chip("Revient", "Chaque année")
    pg.fill("#sw-date", "2027-06-30")
    go()
    check(pg.locator('.wz [aria-label="Mois sans prélèvement"]').count() == 0, "« Sauf en » pour une échéance annuelle")
    go("Créer l'échéance")
    sc = a.js("return Object.values(D.A().sch).find(x => x.name === 'Prime test');")
    check(sc and sc["amount"] == 500 and sc["freq"] == {"n": 1, "u": "y"} and sc["next"] == "2027-06-30" and sc["pay"] == "virement", "revenu annuel : %s" % sc)
    # virement : pas de cartes, nom proposé
    a.js("D.SHEET.open({type: 'op', kind: 'sch'});"); a.wait(500)
    pg.locator(".wz-wide", has_text="Virement").click(); a.wait(300)
    dep = [x.strip() for x in pg.locator('.wz [aria-label="Depuis"] .chip').all_inner_texts()]
    check("Carte Perso" not in dep and "Courant" in dep, "comptes du virement : %s" % dep)
    pg.fill("#sw-amt", "100")
    chip("Vers", "Livret")
    go(); chip("Quel jour", "le 1er"); chip("À partir de", "Décembre"); go(); go("Créer l'échéance")
    sc = a.js("return Object.values(D.A().sch).find(x => x.name === 'Virement vers Livret' && x.amount === -100);")
    check(sc and sc["splits"] == [{"to": liv, "amount": -100}] and sc["next"] == "2026-12-01" and sc["pay"] == "virement", "virement : %s" % sc)
    a.no_errors("échéance pas à pas")
    a.close()


def real_test(path):
    def vrai_fichier_icompta(br, url):
        """Vrai fichier iCompta : soldes projetés de chaque compte = iCompta (aujourd'hui → +13 mois)."""
        # « aujourd'hui » = le jour du fichier (dernière opération validée, jamais après la vraie date du jour), au plus tôt la date des tests
        db = sqlite3.connect(path)
        last = db.execute('select max(date) from ICTransaction where status in ("ICTransactionStatus.ClearedStatus", "ICTransactionStatus.ReconciledStatus") and date <= ?', (dt.date.today().isoformat(),)).fetchone()[0] or ""
        now = max(NOW, dt.datetime.fromisoformat(last[:10] + "T10:00")) if last else NOW
        dates = sorted({now.date().isoformat(), "2026-11-30", "2026-12-31", "2027-01-31", "2027-03-31", "2027-06-30", "2027-12-31"})
        dates = [d for d in dates if d >= now.date().isoformat()]
        # iCompta ne crée les opérations prévues que jusqu'à un certain point (parfois quelques mois pour une échéance) :
        # au-delà, ses soldes « s'arrêtent » alors que Pécule continue. On compare seulement jusqu'à cet horizon.
        lasts = [r[0] for r in db.execute('select (select max(t.date) from ICTransaction t where t.scheduledTransaction = s.ID) from ICScheduledTransaction s '
                                          'where s.numberOfOccurrences is null or s.numberOfOccurrences = ""') if r[0]]
        if lasts:
            horizon = min(lasts)
            if any(d > horizon for d in dates):
                print("      comparaison jusqu'au %s (au-delà, iCompta n'a pas créé toutes ses opérations prévues)" % horizon)
            dates = [d for d in dates if d <= horizon]
        want = real_truth(path, dates)
        a = App(br, url, now=now)
        a.import_ic(path)
        got = a.projected(dates)
        for acc, v in want.items():
            for d, x, y in zip(dates, got.get(acc, [None] * len(dates)), v):
                check(near(x, y), "%s au %s : Pécule %s, iCompta %s" % (acc, d, x, y))
        check_cards(a, n=0 if not a.js("return D.accList(true).some(c => c.type === 'carte');") else None)
        check_budgets(a, path, until="2026-11-30")
        all_screens(a)
        a.close()
    return vrai_fichier_icompta


@test
def accueil_mois_vignettes(br, url):
    """v116 (maquette A « le mois sous les vignettes ») : sous le montant d'une vignette de l'accueil, « reste / dépassé en <mois> » (budget mensuel),
    « en <mois> » s'il est épuisé, « pour le … » (enveloppe datée), « Enveloppe · date » (plusieurs enveloppes datées : la prochaine seulement, v133), « jusqu'au … » (annuel sans date)."""
    a = App(br, url)
    a.import_ic(FICTIF)
    pg = a.pg
    liv = a.acc_id("Livret")
    norm = lambda x: x.replace("\u202f", " ").replace("\xa0", " ")
    a.js("""const t = D.today(), m0 = t.slice(0, 8) + '01', y0 = D.addDays(m0, -40).slice(0, 8) + '01', d1 = D.addDays(t, 40), d2 = D.addDays(t, 70), ops = [['put', {...D.S(), k: 'set', id: 'set_main', mainAcc: arg}]];
      const mk = (id, n, i, lines) => { ops.push(['put', {k: 'bdg', id: 'bdg_v_' + id, name: n, accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 70 + i}]);
        lines.forEach((l, j) => { ops.push(['put', {k: 'cat', id: 'cat_v_' + id + j, name: n + ' cat ' + j, type: 'dep', parent: null}]);
          ops.push(['put', {k: 'bud', id: 'bud_v_' + id + j, budget: 'bdg_v_' + id, cat: 'cat_v_' + id + j, income: false, end: null, carry: false, hist: [], ...l}]); }); };
      mk('m', 'Mensuel test', 0, [{amount: 400, start: m0, dur: {n: 1, u: 'm'}}]);
      mk('o', 'Dépassé test', 1, [{amount: 10, start: m0, dur: {n: 1, u: 'm'}}]);
      mk('e', 'Épuisé test', 2, [{amount: 10, start: m0, dur: {n: 1, u: 'm'}}]);
      mk('a', 'Annuel test', 3, [{amount: 300, start: y0, dur: {n: 1, u: 'y'}}]);
      mk('d', 'Daté test', 4, [{amount: 200, start: D.dueStart(d1, false), dur: {n: 1, u: 'y'}, first: d1, once: false, dueSince: t}]);
      mk('p', 'Plusieurs test', 5, [{amount: 100, start: D.dueStart(d2, false), dur: {n: 1, u: 'y'}, first: d2, once: false, dueSince: t}, {amount: 100, start: D.dueStart(d1, false), dur: {n: 1, u: 'y'}, first: d1, once: false, dueSince: t}]);
      ops.push(['put', {k: 'tx', id: 'tx_v_o', account: arg, date: t, name: 'Achat dépassé', amount: -25, splits: [{cat: 'cat_v_o0', amount: -25}], st: 'saisie', pay: 'cb'}]);
      ops.push(['put', {k: 'tx', id: 'tx_v_e', account: arg, date: t, name: 'Achat épuisé', amount: -10, splits: [{cat: 'cat_v_e0', amount: -10}], st: 'saisie', pay: 'cb'}]);
      return D.Store.bulk(ops);""", liv); a.wait(500)
    a.js("D.NAV.tab('comptes')"); a.wait(700)
    mois = a.js("return ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'][Number(D.today().slice(5, 7)) - 1];")
    day = lambda d: norm(a.js("return D.dayShort(arg).replace(/^1(?=\\s)/, '1er');", d))
    d1, d2, pe = a.js("return [D.addDays(D.today(), 40), D.addDays(D.today(), 70), D.lineAt(D.lineById('bud_v_a0'), D.today()).pe];")
    when = lambda n: (lambda v: norm(v.inner_text()) if v.count() else None)(pg.locator("main .bpill", has_text=n).first.locator(".bwhen"))
    want = {"Mensuel test": "reste en " + mois, "Dépassé test": "dépassé en " + mois, "Épuisé test": "en " + mois,
            "Annuel test": "jusqu'au " + day(pe), "Daté test": "pour le " + day(d1), "Plusieurs test": "Plusieurs test cat 1 · " + day(d1)}
    for n, w in want.items():
        check(when(n) == w, "%s : « %s » au lieu de « %s »" % (n, when(n), w))
    lab = pg.locator("main .bpill", has_text="Dépassé test").first.get_attribute("aria-label")
    check(("dépassé en " + mois) in lab, "lecture vocale sans le mois : %s" % lab)
    a.no_errors("mois sous les vignettes")
    a.close()

@test
def cloture_du_mois(br, url):
    """v117 (maquette A « la clôture du mois ») : un mois fini (dès décembre 2026), Pécule demande ce que devient le reste de chaque budget du mois.
    Rien ne change avant « Valider » (reste réservé, mois suivant inchangé) ; « Reporter le reste » ne fait que proposer « Garder pour … » ;
    garder / autre budget / pris sur le compte, en une seule fois."""
    a = App(br, url, now=dt.datetime(2027, 1, 5, 10, 0))
    a.import_ic(FICTIF)
    pg = a.pg
    jt = a.acc_id("Joint")
    a.js("""const ops = [];
      [['a', 'Clôture A', 300, true, 100], ['b', 'Clôture B', 50, false, 80], ['c', 'Clôture C', 100, false, 40]].forEach(([id, n, amt, carry, spent], i) => {
        ops.push(['put', {k: 'cat', id: 'cat_cl_' + id, name: n + ' cat', type: 'dep', parent: null}]);
        ops.push(['put', {k: 'bdg', id: 'bdg_cl_' + id, name: n, accounts: [arg], remaining: true, remAcc: arg, hidden: false, order: 80 + i}]);
        ops.push(['put', {k: 'bud', id: 'bud_cl_' + id, budget: 'bdg_cl_' + id, cat: 'cat_cl_' + id, amount: amt, income: false, start: '2026-12-01', end: null, dur: {n: 1, u: 'm'}, carry, hist: []}]);
        ops.push(['put', {k: 'tx', id: 'tx_cl_' + id, account: arg, date: '2026-12-10', name: 'Achat ' + n, amount: -spent, splits: [{cat: 'cat_cl_' + id, amount: -spent}], st: 'pointee', pay: 'cb'}]); });
      return D.Store.bulk(ops);""", jt); a.wait(600)
    jan = lambda: a.js("return ['a', 'b', 'c'].map(x => D.lineBudget(D.lineById('bud_cl_' + x), '2027-01-01'));")
    resv = lambda: a.js("return D.occurrences('2027-01-31').filter(o => o.id.startsWith('tx_bc_bud_cl_')).map(o => [o.line, o.date, o.amount]).sort();")
    check(jan() == [300, 50, 100], "avant la décision, janvier ne doit pas bouger : %s" % jan())
    check(resv() == [["bud_cl_a", "2027-01-05", -200], ["bud_cl_c", "2027-01-05", -60]], "reste réservé aujourd'hui : %s" % resv())
    a.js("D.NAV.tab('comptes')"); a.wait(700)
    cc = pg.locator(".closecard")
    check(cc.count() == 1, "carte « Décembre est fini » absente")
    txt = cc.inner_text().replace("\u202f", " ").replace("\xa0", " ")
    check("Décembre est fini" in txt and "budgets à décider" in txt and "30,00 € de dépassement" in txt, "carte : %s" % txt)
    cc.locator("button", has_text="Plus tard").click(); a.wait(300)
    check(pg.locator(".closecard").count() == 0, "« Plus tard » doit cacher la carte")
    a.js("D.SHEET.open({type: 'close'})"); a.wait(600)
    sh = pg.locator(".sheet").last
    row = lambda n: sh.locator(".ccrow", has_text=n).first
    on = lambda n: row(n).locator(".chip.on").inner_text()
    check(on("Clôture A") == "Garder pour janvier" and on("Clôture B") == "Pris sur le compte" and on("Clôture C") == "Sur le compte",
          "choix proposés : %s / %s / %s" % (on("Clôture A"), on("Clôture B"), on("Clôture C")))
    row("Clôture C").locator(".chip", has_text="Autre budget").click(); a.wait(200)
    row("Clôture C").locator("select").select_option("bud_cl_a"); a.wait(200)
    sh.locator(".btn.pri", has_text="Valider").click(); a.wait(700)
    d = a.js("return ['a', 'b', 'c'].map(x => (D.A().bud['bud_cl_' + x].done || {})['2026-12-01']);")
    check(d == ["keep", "absorb", "move:bud_cl_a"], "décisions : %s" % d)
    check(jan() == [560, 50, 100], "janvier après décision : %s" % jan())
    check(resv() == [], "plus de reste réservé : %s" % resv())
    a.js("D.NAV.tab('budgets')"); a.wait(300); a.js("D.NAV.tab('comptes')"); a.wait(500)
    check(pg.locator(".closecard").count() == 0, "la carte doit disparaître une fois tout décidé")
    a.no_errors("clôture du mois")
    a.close()

@test
def decoupage_sans_conflit(br, url):
    """v120 : l'app est découpée en scripts classiques qui partagent leurs déclarations. Une fonction déclarée en haut d'un fichier
    devient une propriété de window : elle ne doit jamais porter le nom d'un objet du navigateur (cas de DataView, qui cassait l'import iCompta).
    Chaque fichier de js/ est chargé par index.html, dans le même ordre que dans sw.js, et l'app démarre sans erreur."""
    files = re.findall(r'<script defer src="\./js/([a-z0-9_-]+)\.js\?v=\d+"></script>', open(os.path.join(ROOT, "index.html"), encoding="utf-8").read())
    check(files and sorted(files) == sorted(f[:-3] for f in os.listdir(os.path.join(ROOT, "js")) if f.endswith(".js")), "fichiers js/ non chargés : %s" % files)
    sw = re.search(r"const JS = \[(.*?)\];", open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read())
    check(sw and re.findall(r'"([a-z0-9_-]+)"', sw.group(1)) == files, "sw.js ne garde pas hors connexion les mêmes fichiers que index.html")
    names = set()
    for f in files:
        names |= set(re.findall(r"^(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)", open(os.path.join(ROOT, "js", f + ".js"), encoding="utf-8").read(), re.M))
    a = App(br, url)
    clash = a.pg.evaluate("ns => { const f = document.createElement('iframe'); document.body.appendChild(f); const g = f.contentWindow; const r = ns.filter(n => n in g); f.remove(); return r; }", sorted(names))
    check(not clash, "noms déjà pris par le navigateur : %s" % clash)
    check(len(names) > 500, "trop peu de déclarations trouvées (%d)" % len(names))
    a.no_errors("démarrage de l'app découpée")
    a.close()

# ---------------------------------------------------------------- lancement
def parallel(args):
    """Lance la batterie sur plusieurs navigateurs à la fois (un processus par part) et rassemble les résultats."""
    import subprocess, time
    t0 = time.time()
    base = [sys.executable, os.path.abspath(__file__), "-j", "1", "--of", str(args.j)]
    if args.icompta:
        base += ["--icompta", args.icompta]
    if args.k:
        base += ["-k", args.k]
    procs = [subprocess.Popen(base + ["--shard", str(i)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for i in range(args.j)]
    lock, res = threading.Lock(), {"ok": 0, "ko": 0, "fails": []}

    def read(p):
        for line in p.stdout:
            line = line.rstrip("\n")
            if line.startswith("@@ "):
                ok, ko = line[3:].split()
                with lock:
                    res["ok"] += int(ok); res["ko"] += int(ko)
                continue
            with lock:
                print(line, flush=True)
                if line.startswith("  ✗"):
                    res["fails"].append(line)
    ths = [threading.Thread(target=read, args=(p,)) for p in procs]
    for t in ths:
        t.start()
    codes = [p.wait() for p in procs]
    for t in ths:
        t.join()
    if any(c not in (0, 1) for c in codes) and not res["ko"]:
        res["ko"] += 1
        print("  ✗ un processus de test s'est arrêté anormalement (codes %s)" % codes)
    if res["fails"]:
        print("\nÉchecs :")
        for f in res["fails"]:
            print(f)
    print("\n%d réussi(s), %d échec(s) sur %d — %d min %02d s sur %d navigateurs" % (res["ok"], res["ko"], res["ok"] + res["ko"], (time.time() - t0) // 60, (time.time() - t0) % 60, args.j))
    sys.exit(1 if res["ko"] else 0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--icompta")
    ap.add_argument("-k")
    ap.add_argument("-j", type=int, default=4, help="nombre de navigateurs en parallèle (1 = un par un)")
    ap.add_argument("--shard", type=int, default=0)
    ap.add_argument("--of", type=int, default=1)
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    if args.j > 1:
        return parallel(args)
    global FICTIF
    FICTIF = os.path.join(OUT, "fictif%s.cdb" % ("-%d" % args.shard if args.of > 1 else ""))
    fixture_icompta.build(FICTIF)
    tests = list(TESTS)
    if args.icompta:
        tests.append(real_test(args.icompta))
    if args.k:
        tests = [t for t in tests if args.k in t.__name__]
    if args.of > 1:
        tests = tests[args.shard::args.of]
    srv, url = serve()
    ok = ko = 0
    with sync_playwright() as p:
        br = p.chromium.launch()
        for t in tests:
            try:
                t(br, url)
                ok += 1
                print("  ✓ %s" % t.__name__, flush=True)
            except Exception as e:
                ko += 1
                msg = str(e) if isinstance(e, Fail) else "%s\n%s" % (e, traceback.format_exc(limit=3))
                print("  ✗ %s : %s" % (t.__name__, msg), flush=True)
        br.close()
    srv.shutdown()
    if args.of > 1:
        print("@@ %d %d" % (ok, ko), flush=True)
    else:
        print("\n%d réussi(s), %d échec(s) sur %d" % (ok, ko, ok + ko))
    sys.exit(1 if ko else 0)


if __name__ == "__main__":
    main()
