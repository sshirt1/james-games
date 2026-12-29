#!/usr/bin/env python3
"""Made daily-five/words.js (the answers) and daily-five/guesses.js (every word that may be guessed), once.

    pip install wordfreq && python3 daily-five/tools/build-words.py            writes guesses.js again (words.js stays)
    python3 daily-five/tools/build-words.py --answers                          a whole new words.js: NEVER once the game is live

Answers: 5-letter words from word-garden/common.txt that people use often (wordfreq), without plurals and -ED words, and
without the ones in NO, read through by hand: names, grown-up or sad words, second spellings and words few people know.
Guesses: every 5-letter word in Word Garden's two lists.
"""
import random, sys
from pathlib import Path
here = Path(__file__).resolve().parent.parent; wg = here.parent / 'word-garden'
rd = lambda f: {w.strip().lower() for w in (wg / f).read_text().split()}
NO = set("""
doing going being using dying lying tying vying suing owing about wanna gonna gimme lemme kinda sorta dunno whose whom
death abuse drunk slave idiot moron bloody devil trump maria carol peter harry roman robin lynch sally holly sonic manga canon alpha
omega delta gamma sigma theta merge saint bible rabbi psalm papal crypt christ islam pagan deity altar abbey godly friar vicar
weird vodka booze liter wine drank opium vinyl bowel feces urine sperm penal thong kinky erect groin bosom booty bigot sissy harem junta vomit
tumor fetus slain felon obese fatty latex libel massa morgue rebel ovary aorta molar serum sinus fungi mucus
paddy caste labor corps inter circa multi metro medi biblical midst suite franc pence tonne taxis naval civil arson crime killer rifle
bomb grave coffin corpse blast slay theft thief stole wound fatal toxic venom noose peril siege brute slash stab choke
strangle bleed noir psych phony lousy scalp macho sauna boxer sever scorn livid wrath crude nasty bully tramp whiff snuff
cigar smoke smoky booby hooker booby spank frisk wench hussy pimp
asset audit inert privy edict tenet sieve ether adage chasm foray tacit gaunt brunt totem tonal inept valet foyer polio penny
wield ruddy vouch knoll ergot dowry suave heave junta genus flora algae viola linen resin ebony
mamma emoji ebook metre tonic vapor honor humor rumor labor savor valor visor favor color tumor grey ardor
fewer newer nicer older safer wider wiser finer freer rarer truer cuter lower upper outer drier dryer flier fries flies cries dries spies
newly badly sadly madly oddly aptly hotly fully
begun drawn blown flown woven shone slain swore sworn swung stung flung clung hewn borne awoke woken risen arose spoke broke
meant dealt burnt leapt crept slept swept knelt wept spent built stood stuck threw shook froze drove
groan depot quota debit lease payer donor buyer voter maker taker saver eater diver mover mower mixer
tally annex rouge fluke vogue vista motif atlas niche paste
arbor aspen birch poppy slate loser stark scant
runny heady horde feudal regal prose haunt scour stave waive libel quell sieve
abbot envoy cadet barge junta canoe hutch guild sedan suede denim
cocoa cider beret banjo
enact evict exert expel erode elect emerge
crass brash haste hasty
dogma ethos ethic axiom idiom farce angst
grime filth slime scum
rouse souse louse
gurus demon squat butte torso verge forte lathe beset lymph smite smelt pique revue creed shoal taint girth adobe fauna quark modal mason wreak shire epoch beset ergot
swine leach stint onset pious evoke incur undue barge mania spoof rowdy madam
""".split())
KEEP = set("""canoe cocoa cider banjo denim linen suede hutch atlas emoji fluke paste slate poppy birch aspen hasty honor humor color favor labor groan penny vista slime spoke broke
lower upper diver eater maker built stuck drove begun older fries spies badly sadly fully quota sedan cadet about canon tally naval civil prose merge pence smoky robin tonic voter elect sieve beret pasta rebel haunt molar metro midst""".split()) - {'canon', 'pence', 'midst'}
def answers():
    from wordfreq import zipf_frequency as z
    allw = rd('words.txt') | rd('everyday.txt')
    def ending(w):
        if w.endswith('s') and not w.endswith(('ss', 'us', 'is')) and w[:-1] in allw: return True
        if w.endswith('es') and w[:-2] in allw: return True
        return w.endswith('ied') or (w.endswith('ed') and any(x in allw for x in (w[:-1], w[:-2], w[:-3])))
    c = sorted(w for w in rd('common.txt') if len(w) == 5 and w.isalpha() and not ending(w) and z(w, 'en') >= 2.9 and (w not in NO or w in KEEP))
    random.Random(20261228).shuffle(c); return c
if '--answers' in sys.argv:
    a = answers(); s = ''.join(a)
    (here / 'words.js').write_text("""// 🖐️ Daily Five: the answers, five letters each, in the order the days use them (day 1 is START in day.js). After the last one it starts
// over. Never reorder or change one: only add at the end (saved results and the day's word go by place). Free play and challenges pick from the same list.
export const ANSWERS = `
""" + '\n'.join(s[i:i + 150] for i in range(0, len(s), 150)) + "`.replace(/\\s/g, '').match(/.{5}/g);\n")
    print(len(a), 'answers')
import re
ans = re.sub(r'\s', '', (here / 'words.js').read_text().split('`')[1]); ans = {ans[i:i + 5] for i in range(0, len(ans), 5)}
g = sorted({w for w in rd('words.txt') | rd('everyday.txt') if len(w) == 5 and w.isalpha()} - ans); s = ''.join(g)
(here / 'guesses.js').write_text("// 🖐️ Daily Five: words that may be guessed but are never the answer. Written by tools/build-words.py from Word Garden's lists.\nexport const MORE = `\n" + '\n'.join(s[i:i + 150] for i in range(0, len(s), 150)) + "`.replace(/\\s/g, '').match(/.{5}/g);\n")
print(len(g), 'more guesses')
