#!/usr/bin/env python3
"""Builds word-shake/defs/: short definitions for the words Word Shake accepts.

Source: Open English WordNet (CC BY 4.0, built on Princeton WordNet).
    git clone --depth 1 https://github.com/globalwordnet/english-wordnet
    python3 word-shake/tools/build_defs.py <path to english-wordnet>/src/yaml

One small JSON file per first two letters: {"word": "text"} or {"cats": ">cat"} (a form of another word).
"""
import json, re, shutil, sys
from pathlib import Path
import yaml

src = Path(sys.argv[1])
root = Path(__file__).resolve().parents[2]
words = set((root / 'word-garden/words.txt').read_text().split())
words |= set((root / 'word-garden/everyday.txt').read_text().split())
load = lambda p: yaml.load(p.read_text(), Loader=yaml.CSafeLoader)

# ── Kids play this: senses that are slurs, swearing or about sex are left out.
BAD_LABEL = re.compile(r'slur|vulgar|obscen|disparag|derogat|offensive|profan|curse|swear', re.I)
BAD_TEXT = re.compile(r'\b(sex|sexual\w*|sexy|intercourse|copulat\w*|genital\w*|penis|vagina\w*|vulva|clitoris|testicle\w*|scrot\w*|semen|orgasm\w*|'
                      r'ejaculat\w*|masturbat\w*|prostitut\w*|whore\w*|brothel|porn\w*|erotic\w*|lewd|buttocks|anus|excrement|feces|urinat\w*|urine|defecat\w*|'
                      r'rape[ds]?|raping|incest\w*|sodom\w*|fellatio|cunnilingus|obscen\w*|vulgar|offensive|slur|disparaging|derogatory|contemptuous term|'
                      r'ethnic term|suicide)\b', re.I)
NEVER = set('''anal anally anus anuses penis penises vagina vaginas semen scrotum testes vulva arse arses ass asses bastard bastards bitch bitches bollock bollocks boner boners boob boobs bugger buggers bullshit clit clits cock cocks coon coons
crap craps cum cums cunt cunts dago dagos damn dick dicks dildo dildos dyke dykes fag faggot faggots fags fart farts fuck fucked fucker fucks gook gooks
jism jizz kike kikes nigger niggers nigga niggas paki pakis piss pissed pisses poon prick pricks pussy pussies rape raped rapes rapist retard retards
shag shags shat shit shits slut sluts spic spics tit tits turd turds twat twats wank wanks wog wogs wop wops whore whores'''.split())

synsets = {}
for f in src.glob('*.yaml'):
    if not f.name.startswith(('noun.', 'verb.', 'adj.', 'adv.')):
        continue
    synsets.update(load(f))
name_of = lambda sid: ' '.join(synsets.get(sid, {}).get('members', []))
bad_labels = {sid for sid in synsets if BAD_LABEL.search(name_of(sid))}

def usable(sid, sense):
    s = synsets.get(sid)
    if not s:
        return None
    labels = set(s.get('exemplifies', [])) | set(sense.get('exemplifies', []))
    if any(BAD_LABEL.search(str(x)) or x in bad_labels for x in labels):
        return None
    d = s['definition'][0]
    d = d if isinstance(d, str) else d.get('value', '')
    return None if BAD_TEXT.search(d) else d

def short(d, limit=100):
    d = re.sub(r'\s+', ' ', d).strip().strip('"')
    head = d.split(';')[0].strip()
    if len(head) >= 20:
        d = head
    if len(d) > limit:
        d = d[:limit].rsplit(' ', 1)[0].rstrip(' ,:(') + '…'
    return d.rstrip(' :,')

POS = {'n': 'noun', 'v': 'verb', 'a': 'adjective', 's': 'adjective', 'r': 'adverb'}
entries, forms, has = {}, {}, {}
for f in sorted(src.glob('entries-*.yaml')):
    for lemma, by_pos in load(f).items():
        lemma = str(lemma)
        if not re.fullmatch('[a-z]+', lemma):   # names and phrases can't be played
            continue
        parts = {}
        for pos, e in by_pos.items():
            p = pos[0]
            p = 'a' if p == 's' else p
            has.setdefault(lemma, set()).add(p)
            for irregular in e.get('form', []):
                forms.setdefault(str(irregular), (lemma, p))
            found_senses = [(n, d) for n, sense in enumerate(e.get('sense', [])) if (d := usable(sense['synset'], sense))]
            if found_senses:
                # skip “(American football) …” style special meanings when there is a plain one
                n, d = next((x for x in found_senses if not x[1].startswith('(')), found_senses[0])
                parts.setdefault(p, (n, len(e['sense']), short(d)))
        if parts:
            # the part of speech with the most meanings is usually the everyday one; show at most two
            weight = lambda p: parts[p][1] * {'n': 6, 'v': 2}.get(p, 1)   # nouns are what people expect first
            order = sorted(parts, key=lambda p: (-weight(p), 'nvar'.index(p)))
            order = order[:1] + [p for p in order[1:2] if parts[p][1] >= 3]
            entries[lemma] = '\n'.join(f'{POS[p]}: {parts[p][2]}' for p in order)

# Little words a dictionary of nouns and verbs leaves out.
SMALL = json.loads((Path(__file__).parent / 'small_words.json').read_text())
for w, d in SMALL.items():
    entries[w] = f'{d}\n{entries[w]}' if w in ('can', 'may', 'will', 'must', 'might') and w in entries else d

def bases(w):
    """Possible (base word, parts of speech it must be) for a regular ending."""
    def cut(n, add=''):
        return w[:-n] + add
    if w.endswith('ies'): yield cut(3, 'y'), 'nv'
    if w.endswith('es'): yield cut(2), 'nv'
    if w.endswith('s') and not w.endswith('ss'): yield cut(1), 'nv'
    if w.endswith('men'): yield cut(3, 'man'), 'n'
    for end, pos in (('ed', 'v'), ('ing', 'v'), ('er', 'a'), ('est', 'a')):
        if not w.endswith(end):
            continue
        stem = w[:-len(end)]
        if end != 'ing' and stem.endswith('i'): yield stem[:-1] + 'y', pos
        if len(stem) > 2 and stem[-1] == stem[-2]: yield stem[:-1], pos
        yield stem + 'e', pos
        yield stem, pos
        if end == 'ing' and stem.endswith('y'): yield stem[:-1] + 'ie', pos

# Unusual words WordNet lacks come from Webster's (1913, public domain):
#   git clone --depth 1 https://github.com/matthewreagan/WebstersEnglishDictionary
def tidy(d):
    d = re.sub(r'\s+', ' ', d).strip()
    d = re.sub(r'^(\d+\.|\([a-z]\)|\([^)]{0,30}\)|\[[^\]]{0,60}\])\s*', '', d)
    d = re.split(r'(?<=[a-z\)]{2})\.(?=\s|$)|\s\d\.\s|;', d)[0].strip()
    if len(d) < 8 or d.lower().startswith(('see ', 'of ', 'imp.', 'p. p', 'pl.', 'same as', 'obs', 'alt. of')) or BAD_TEXT.search(d):
        return None
    return short(d)

webster = {}
if len(sys.argv) > 2:
    for w, d in json.loads(Path(sys.argv[2]).read_text()).items():
        if re.fullmatch('[a-z]+', w) and w not in entries and w not in NEVER and (t := tidy(d)):
            webster[w] = t

def found(b, pos=None):
    if b in NEVER:
        return False
    if b in entries:
        return pos is None or b in SMALL or bool(has.get(b, set()) & set(pos))
    return b in webster

def base_of(w, deeper=True):
    """The word w is a form of, if we can define it."""
    if w in forms and found(forms[w][0]):
        return forms[w][0]
    for b, pos in bases(w):
        if found(b, pos):
            return b
    if deeper and w.endswith('s'):   # a plural of a word that is itself a form: trespassers
        for b, _ in bases(w):
            if b in words and (deep := base_of(b, False)):
                return deep
    return None

out = {}
for w in words:
    if w in NEVER:
        continue
    if w in entries:
        d = entries[w]
        b = forms[w][0] if w in forms else None
        if not b and len(w) >= 5 and w.endswith(('ing', 'ed')):
            b = next((x for x, p in bases(w) if p == 'v' and x != w and found(x, p)), None)
        if b and b != w and found(b):
            d += '\n>' + b
        out[w] = d
        continue
    b = base_of(w)
    if b:
        out[w] = '>' + b
    elif w in webster:
        out[w] = webster[w]
    elif w.endswith('ly') and len(w) > 4:
        for a in (w[:-2], w[:-3] + 'y', w[:-1] + 'e', w[:-4]):
            if found(a, 'a'):
                out[w] = 'adverb: in a way that is “' + a + '”\n>' + a
                break
    if w not in out:
        for pre, means in (('un', 'not'), ('non', 'not'), ('re', 'again:'), ('over', 'too much:'), ('out', 'more or better than:'), ('mis', 'wrongly:'), ('pre', 'before:')):
            rest = w[len(pre):]
            if w.startswith(pre) and len(rest) >= 4 and (found(rest) or base_of(rest)):
                out[w] = f'{means} “{rest}”\n>{rest if found(rest) else base_of(rest)}'
                break

# a form can point to a base that isn't itself playable (too short, say): keep the base too
for v in list(out.values()):
    b = v.split('\n')[-1]
    if b.startswith('>') and b[1:] not in out:
        out[b[1:]] = entries.get(b[1:]) or webster[b[1:]]

dest = root / 'word-shake/defs'
shutil.rmtree(dest, ignore_errors=True)
dest.mkdir()
files = {}
for w in sorted(out):
    files.setdefault(w[:2], {})[w] = out[w]
for k, v in files.items():
    (dest / f'{k}.json').write_text(json.dumps(v, ensure_ascii=False, separators=(',', ':')))
(dest / 'LICENSE.txt').write_text(
    'Definitions in this folder are from Open English WordNet (https://en-word.net), licensed CC BY 4.0,\n'
    'which is derived from Princeton WordNet, plus some unusual words from Webster’s 1913 dictionary (public domain).\n'
    'They were shortened and filtered by ../tools/build_defs.py.\n\n'
    + (src.parents[1] / 'WNDB_License.txt').read_text())
for name in ('everyday', 'words'):
    all_w = (root / f'word-garden/{name}.txt').read_text().split()
    hit = sum(w in out for w in all_w)
    print(f'{name}: {hit}/{len(all_w)} have a definition ({100 * hit / len(all_w):.1f}%)')
size = sum(f.stat().st_size for f in dest.iterdir())
print(f'{len(files)} files, {size / 1e6:.1f} MB, largest {max(f.stat().st_size for f in dest.iterdir()) // 1000} KB')
