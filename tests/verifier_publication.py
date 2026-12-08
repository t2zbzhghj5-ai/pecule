#!/usr/bin/env python3
"""Vérifications avant et après la publication de Pécule.

Avant de pousser :   python3 tests/verifier_publication.py
Après avoir poussé : python3 tests/verifier_publication.py --apres

Avant : même numéro de version dans index.html (APP_VERSION) et sw.js (CACHE),
ligne « Nouveautés » (NEWS) pour cette version, code de l'app lisible par JavaScript
(une virgule oubliée dans NEWS empêchait l'app de démarrer), et aucune donnée personnelle
dans les lignes ajoutées depuis la dernière publication : numéros de carte ou IBAN, et les
mots de tests/out/mots-interdits.txt (un par ligne ; ce fichier n'est jamais publié).
Après : GitHub Pages a bien publié le dernier commit (sinon : relancer avec un commit vide).
"""
import json, os, re, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REPO = "t2zbzhghj5-ai/pecule"
WORDS = os.path.join(HERE, "out", "mots-interdits.txt")
problems, notes = [], []


def git(*a):
    return subprocess.run(["git", "-C", ROOT, *a], capture_output=True, text=True).stdout


def read(name):
    return open(os.path.join(ROOT, name), encoding="utf-8").read()


def check_versions(html):
    m = re.search(r"const APP_VERSION = (\d+);", html)
    c = re.search(r'const CACHE = "pecule-v(\d+)";', read("sw.js"))
    if not m or not c:
        problems.append("numéro de version introuvable (APP_VERSION dans index.html ou CACHE dans sw.js)")
        return None
    if m.group(1) != c.group(1):
        problems.append("versions différentes : APP_VERSION %s, sw.js pecule-v%s" % (m.group(1), c.group(1)))
    return int(m.group(1))


def check_script(html, ver):
    """Le code de l'app doit se lire sans erreur de syntaxe, et NEWS doit avoir une ligne pour la version."""
    blocks = re.findall(r'<script type="module">(.*?)</script>', html, re.S)
    if not blocks:
        problems.append("script principal introuvable dans index.html")
        return
    try:
        subprocess.run(["node", "--version"], capture_output=True, check=True)
    except Exception:
        notes.append("node absent : syntaxe du code non vérifiée")
        return
    code = max(blocks, key=len)
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", delete=False, encoding="utf-8") as f:
        f.write(code)
        path = f.name
    r = subprocess.run(["node", "--check", path], capture_output=True, text=True)
    if r.returncode:
        lines = [x for x in r.stderr.splitlines() if x.strip()][:6]
        problems.append("erreur de syntaxe dans le code de l'app (l'app ne démarrerait pas) :\n      " + "\n      ".join(lines))
    m = re.search(r"const NEWS = (\{.*?\n\});", code, re.S)
    if not m:
        problems.append("objet NEWS introuvable")
    else:
        r = subprocess.run(["node", "-e", "const N = %s; process.stdout.write(JSON.stringify(Object.keys(N)))" % m.group(1)], capture_output=True, text=True)
        if r.returncode:
            problems.append("NEWS illisible (virgule oubliée ?) : " + next((x.strip() for x in r.stderr.splitlines() if "Error" in x), "?"))
        elif ver is not None and str(ver) not in json.loads(r.stdout):
            notes.append("pas de ligne NEWS pour la version %d (normal si la mise à jour ne se voit pas)" % ver)
    os.unlink(path)


def check_personal():
    """Lignes ajoutées depuis la version en ligne : pas de numéro de carte, d'IBAN, ni de mot interdit."""
    subprocess.run(["git", "-C", ROOT, "fetch", "-q", "--depth=20", "origin", "main"], capture_output=True)
    diff = git("diff", "-U0", "origin/main...HEAD", "--", ".", ":!tests/out") + git("diff", "-U0", "HEAD", "--", ".", ":!tests/out")
    words = []
    if os.path.exists(WORDS):
        words = [w.strip() for w in open(WORDS, encoding="utf-8") if w.strip() and not w.startswith("#")]
    else:
        notes.append("pas de liste de mots interdits (%s) : seuls les numéros de carte et IBAN sont cherchés" % os.path.relpath(WORDS, ROOT))
    pats = [("numéro de carte", re.compile(r"\b(?:\d{4}[ -]?){3}\d{4}\b")), ("IBAN", re.compile(r"\bFR\d{2}(?:\s?[0-9A-Z]{4}){5}", re.I))]
    pats += [("mot interdit « %s »" % w, re.compile(r"(?<![\w])" + re.escape(w) + r"(?![\w])", re.I)) for w in words]
    f, n = None, 0
    for line in diff.splitlines():
        if line.startswith("+++ "):
            f = line[6:] if line.startswith("+++ b/") else None
        elif line.startswith("@@"):
            m = re.search(r"\+(\d+)", line)
            n = int(m.group(1)) if m else 0
        elif line.startswith("+") and f:
            for what, rx in pats:
                if rx.search(line):
                    problems.append("%s dans %s, ligne %d : %s" % (what, f, n, line[1:].strip()[:100]))
            n += 1
    if git("status", "--porcelain", "--", ".", ":!tests/out").strip():
        notes.append("des fichiers ne sont pas enregistrés dans Git (git status)")


def after():
    sha = git("rev-parse", "HEAD").strip()
    print("Publication du commit %s…" % sha[:7])
    for i in range(30):
        r = subprocess.run(["gh", "api", "repos/%s/actions/runs?per_page=5" % REPO], capture_output=True, text=True)
        runs = [x for x in json.loads(r.stdout or "{}").get("workflow_runs", []) if x.get("head_sha") == sha] if r.returncode == 0 else []
        if runs:
            x = runs[0]
            if x["status"] == "completed":
                if x["conclusion"] == "success":
                    print("✓ Publié sur GitHub Pages (%s)." % x["name"])
                    return 0
                print("✗ Publication en échec : %s" % x["conclusion"])
                return 1
        time.sleep(10)
    print("✗ Aucune publication pour %s après 5 minutes : pousser un commit vide (git commit --allow-empty) pour la relancer." % sha[:7])
    return 1


def main():
    if "--apres" in sys.argv:
        sys.exit(after())
    html = read("index.html")
    ver = check_versions(html)
    check_script(html, ver)
    check_personal()
    for x in notes:
        print("  · " + x)
    if problems:
        print("✗ À corriger avant de publier :")
        for x in problems:
            print("  - " + x)
        sys.exit(1)
    print("✓ Prêt à publier la version %s." % ver)


if __name__ == "__main__":
    main()
