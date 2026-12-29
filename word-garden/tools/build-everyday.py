#!/usr/bin/env python3
"""Builds word-garden/everyday.txt, the 🗣️ Everyday words list (Word Garden and Word Shake).

    pip install wordfreq
    npm pack wordlist-english && tar xzf wordlist-english-*.tgz      (makes a folder called package)
    python3 word-garden/tools/build-everyday.py path/to/package

Run tools/build-words.js first if words.txt or common.txt has to change too.

Everyday = common.txt (the simple words the computer players use) plus every other word in words.txt that people
really know: ZIT, JAVA, AQUA, ZEN, but not QAT, AITCH or XU. How it decides:
  - 2 to 4 letters: only the words picked by hand below, because short odd words cause the most trouble.
  - 5 letters and up: words in ordinary spell-checker lists (SCOWL sizes up to 60) that turn up often enough in real
    writing (wordfreq's Zipf score), without the ones in NOT_FIVE and NEVER.
  - other endings of a new word (ZITS, ZAPPED) when words.txt has them.
Somebody misses a word? Add it to SHORT or MORE. A word shouldn't count? NOT_FIVE, or NOT_THESE for any length.

Sources: SCOWL by Kevin Atkinson (SCOWL-COPYRIGHT.txt), through the npm package wordlist-english, and the word
frequencies in wordfreq by Robyn Speer (https://github.com/rspeer/wordfreq, data CC BY-SA 4.0).
"""
import json, re, sys
from pathlib import Path
from wordfreq import zipf_frequency

SHORT = set("""
aah abs aha alp aw awl axe bah bam bio bot bro brr bur doc emu ew fax fob gad goo hah haw heh hex hob hon hun ick jag jib kip koi
lei lox lux mac max mic mid nah nib nix nth nub oat oft ok ooh ops orb orc pic pip pom pox pug rad raj rec ref rep res sax sec shh
sim sis sol soy tad tam tat tic tog tsk tut tux uh um ump var veg vim yah yay yea yeah yep yin yip yo yuk yum yup zag zap zen zig
zit
abut achy agog ahem aloe alps alum ammo amps ankh anti apse aqua arty ashy atop auks aver avers awls awns awol axel axon bade bane
barf bast bate beau beck beep berg beta bevy bias bibs bios birch blah blam bola boll bolo bonk bops bots boxy bozo brie brig brin
bros bund bunt burp burs busk buss cafe cafes cams carb chai chez chia chit chub ciao coda coif cola cols comp conk coot corm cosy
cowl craw crud cuds curs cusp cuss cyan dada dale dang deco dell demo dewy dhow dibs dido ding dint dirk diss ditz diva docs doff
dojo dolt dork dorm dorms doth dour dozy drab dram drat duos dyad dyer ebon ecru eggy elan emus epos espy etas euro exec expo eyre
fain fauns faux fava fave feta fete feud fiat fief fife fink flab flan flax flay floe flub fobs foci fops fora foss frat fuji funk
futz gaff gags gala gals gams geek geez gels gems ghat ghee giga gird gist glob glop glug gobs goer gogo goop goos grad gram gran
grey grit grog gunk guru gyro haft hajj hake hasp hath heck heft hewn hoax hoer hogan hora howl hula huns hype hypo iamb ibex ibis
icky ides iffy ikon ilk jags jape java jean jeep jeez jibs jink jive jock joey joss jowl juju juke kale kart keno kerb khan kink
kith kohl kook kris kudu lama lamb lank lass leal lech leek leet leis lien limo limy lire lite lobe loch loci loco lode loge logy
loon lorn lout luau luge luna lynx mach mage magi mags mana marl maws maxi mayo mead meld memo mesa mewl mica mics midi miff mils
mini miso moll mono mote mots muds mums myna naan nada nags nape nary nave neap neem nerd ness nibs nigh noel noir nope nosh nova
novae nubs nuke oats obit oink oohs oops oozy opus orbs orca orcs oryx ouzo pals paps para pawl pecs peen pent perm perms peso
pfft phew pica pics pied pimp ping pips pita pith pleb pock pols poly pong pony pooh posh pouf prat prep prez prof prom psst pubs
puce puds pugs puma pupa quad quid raga raja raki rand razz reck recs redo refs repo reps rial riff rill rime rite roan roil rood
rook rove rube ruck rusk sago sake sari sass sate sawn scad scam scat scow scud seer semi sera serf shad shah sham shim shiv shoo
sims skua slaw sloe slue smit snit sols song sora souk soya spec sped spiv stat stet suet sumo sump sups surf suss swag swot sync
tabu tads taka tamp tarn taro tarp tats taut teal temp tern thru tiki tine tipi titi toffs tofu toga toke tome toms tony toot torr
tort tosh trad trey trig trug tsar tuff tuts tutu twas twit tyke typo tyre urea uric vale vamp veep vela veld vert vibe viol viva
vole wack wadi wale ware weal weft weir weld wham whey whig wily wimp wino wonk wort yang yawl yaws yeah yeas yips yobs yogi yore
yuan yule yups yurt zags zaps zebu zing zits
""".split())

# 5-letter words the lists call ordinary but that aren't worth taking (names, jargon, foreign, grown-up).
NOT_FIVE = set("""
abbas abeam achoo actin aerie aggie aggro alack alamo alkyd alkyl ambit amide amine amour anent anise antes apace areal ariel
arras aspic atria auxin avant bairn banco banes banns baste beaus becks beery begum benny bergs bertha betas betel betta bilbo
billy bimbo bizet bolas boles boner bongs bosom boson braes brant braze brees brent breve brier brill britt brock bruit buffy
bunts burgh burke burls bursa busty butty byres calif calla campo canst cants capos carom carpi carte caver ceres chang chert
chico chile chine cirri clary clays clews cline cocci cocos coeds colas coles colin comer comte conte coots corms costa cotes
cotta covey creel crore cruse cuppa curia curie dales davit deary debar deist delft derry devon dewar dhoti dicky dicta didst
dilly dinar dirks dolce dolor donna doper dorks dotty dowse doyen drupe ducat duffs dumas durst durum dyers eared eland ergot
erica ester ethyl ewers fanny farad farts fatso fatwa fecal femme fermi fetal fiefs finis finks finny firth fitch flack flays
fossa frats fritz frosh fugal furze gamin gammy garth gauss gemma genoa ghats gimps gimpy glans golly gonad gouty grans grebe
greek grist gunny gussy hades hadst hafiz hajji hakim hallo hammy hamza hanks henry heres heros hewer hogan homer honda hooch
horas horst hurst hussy hymen idyll ileum iliad ilium infra ionic jacky jammy japan jemmy jenny jerry jesse jihad jimmy jinni
jocks johns jones judas junco kappa karst kelly kerry khans klutz kraal kraft krone kyrie labia lacey laird laity laker lakhs
lanai lapin lapis lardy laura lazar leary leone levin lewis lexis liang lindy lings llano loamy locum lodes logan loris lotte
lough louie louis louts lubes macon madre mages mammy manse manus marge massa masse mater maven mavis mayan mayst melds merle
meson micks middy milch miler milos minas minim mirza mitre moggy moira moire mondo monte moray mores motet mufti nacre naiad
nance nancy narcs nares natch nates navvy neath nelly nevus newel nicol nisei nonce noway nubby ocker oriel ortho ovate paean
pally panto paras paris parry patsy pawky peaty pedro perry petit phial pilar piney pinko pinny pinot pipit plage plats playa
poesy polis polys pommy pone popes poppa popsy pshaw pubes pubic pubis pukka pupae pupal quins quint quoin quoth radon ragas ralph
ramie randy ranis raspy recto redox redux regina renal rheum rials ricks riley ritzy rives riyal roger roper rouen rowan rowen
rubes runic sabra sacra sadhu sahib saith santo saran sarin satyr savoy saxes scarp scats schmo scrip sebum seine senna senor
serge seton setts shags shahs shawn shays sheik shewn shiva sibyl silva skint skoal skuas snell snood sodom sonny sower soyuz
spake spoor squab squib stade stria sulfa sully summa supra swain swede swiss sykes sylph tabla takin talus tammy tansy tarsi
tatar taxon telex telly tench terra tesla tetra texas thane thine thole thrum tilth tommy tonga treys trier trois tromp tubal
tunny turks tushy twixt ulnar umbel umbra vagus varna velar verso vichy villi vitae vivas voile volta vulva wader wadis wales
walla wally waugh wefts welch welly welsh wends wests whigs whoso wigan wight willy wised withe wolds worsted wrack wroth xerox
yahoo zaire zloty
""".split())

# Longer words people know that the lists call rare.
MORE = """
acceptor aeroplane aeroplanes ageing alas ambience amidst amongst analytics anime aqua aquas archeology artisanal attaches avatar
avatars avocado axed axes backcountry backstroke bagel bagels baller bandana bandanas bangers biking billy
biometric blender blenders blitz boink boxers bra burrito burritos cabernet caesar canine carpool carpooled carpooling carpools
catalogs cellphone chai chakra challah chaperone chateau cheerleading cheeseburger cheeseburgers chilli chorizo christen citrate
cliche cliches clientele cornerback cornflakes cosplay cowabunga dad dazzle deepwater defenseman deli diehard diffuser ditzy
doggie doggies donut donuts download dreidel dreidels driverless drone drones dystopian enquire enquiry entree entrees equalizer
equinox equinoxes everyman exes eyewear falafel faraday fiance fiancee filmmaking fizzy fjord fjords flappy flyers foxy frizzy
frontline fuzzy gamer gamers gaming geek gelato getter goodie goodies grandad grandkids grandmaster granger grey greyer greyest
grinch guzzle guzzled haze hearted hexed hexes homeschool hoodie hoodies hotdog hotdogs hotline hummus humongous hurray hydration
hydropower ibexes imposter improv jacuzzi jalapeno jalapenos java javas jazzy jewellery jinxed judgement judgements jukebox
jukeboxes jumbo kablooey kaboom karaoke karate kayak kayaks kebab kebabs keyboard kimchi klutzy kugel latke latkes latte lattes
lego likeable lockdown lockdowns looney loveable lox lynxes macintosh martian martians matchup matchups matinee matinees matzah
matzo matzos maxi menorah menorahs mensch meow meowed meows midwestern minivan minivans mocha mochas moussaka moustache moustaches
moveable multiplayer multiplex neuroscience newbie newbies ninja ninjas nite nova omelette omelettes onwards onyx oversized oxen
panda pandas pasta payback personhood pesto pestos pizza pizzazz playdate playdates playlist playmaker playoff playoffs playtime
positivity pox poxes preorder preschooler preseason prix prosthetics protestors punisher quack quacked quacks quads quagga quartz
quesadilla quesadillas queso quesos quiche quiches quid quids quill quills quince quinces quinoa quirk quirky quokka razzle reboot
rebooted reboots relatable responder responders ribbit robocall rollout romano roundtable salsa savannah schlep schmooze seater
shalom sherpa shoppers shush sizeable skateboarder skateboarding skatepark sleepover sleepovers slime smoothie smoothies
snowboarder snowboarding sooners sphinx spinoff sponsorships spritz spritzes squeegee squish squished squishy standup starship
starships storey storeys subtype sukkah supercar supercars superhero superheroes swoosh taco tacos takedown thrusters thunderbird
titans todays torah touchdown touchdowns traveller travellers trippy triton tumour tween unbox unboxed unboxing undead underserved
undiagnosed unrivalled uptime utopian valkyrie vegan vegans veggie veggies vexed vixen vixens vroom waltz waxy wearables webpage
whisky whistleblower whistleblowers whoosh wingman wizened woof xenon xylophone xylophones yarmulke yikes yippee yoghurt yolks
yucca yuck yucky yum yummy zany zap zapped zapper zapping zens zesty zigzag zigzagged zigzags zippy zits zombie zombies zoom
""".split()

# Endings that come out odd, and anything else to keep out.
NOT_THESE = set("""
thew thews thewy delly jivey pocky jager japer japed japes jape jujus rajes sises slued slues tokenism avers aver anteing banes bane ganja zetas
""".split())

# Never added: grown-up, crude or unkind words (words.txt has its own list in build-words.js)…
NEVER = re.compile(r'^(nigg|urethr|tampon|brothel|boob|strip(tease|per)|pubic|pubes|penil|vulva|labia|hymen|gonad|cervi(x|cal)|chlamyd|herpes|vibrator|fetish|hedonis|homoerot|homosexual|heterosexual|bisexual|asexual|transsex|sodom|rectal|rectum|anal$|anus|genital|erogen|aphrodis|concubin|harlot|strumpet|floozy|floozie|hussy|hussies|tramp$|bimbo|fatso|fatty|midget|gimp|poon|farts?$|fart(ed|ing)$|turd|snot$|barfly|nympho|lech(er|es|ers|erous|ery)?$|lascivi|libid|lust|smut|nud(e|ist|ism|ity)|naked|hooch|stoner|heroin$|cocaine|marijuana|hashish|bong|opium|suicid|genocid|necrophil|infanticid|castrat|circumcis|ejacul|impoten|menstru|uter|ovar|placenta|undersex|oversex|unsex|sexis|sexless|sext|sexol|whor|mulatto|negro|oriental|gyp|jew|goy|shiks|eskimo|squaw|heathen|exhibitionis|voyeur|cuckold|adulter|paramour|seduc|bordello|bawd|busty|buxom|bosom|cleavage|crotch|groin|jock(strap)|panty|panties|thong|pee(d|s|ing)$|piddl|enema|diarrh|hemorrhoid|vomitous|deflower|philander|hangm|slag|floozi|snog|shag|sadis|masochis|sadomaso|topless|bestial|molest|spasm|lynch|bumf|hustler|bonk|randy|horni|ponc|poof|blackamoor|lesbian|transvest|geld|pansy|pansies|jism|kinky|kinki|tarts?$|trollop|doxy|tush|titill|skank|spaz|dope|toke|crackhead|junkie|johns?$|wuss|minx|pimp$|huns?$|coot$|slut)')
# …except these, which only look like them.
FINE = set("""
adulterate adulterated adulterates adulterating bongo bongos bonkers coot coots crotchety gypsum hangman hangmen jewelled jeweller
jewellers jewellery lustre pansies pansy sextant sextants sextet sextets sexton sextons spasm spasms spasmodic vibratory whorl whorled whorls
""".split())

here = Path(__file__).resolve().parents[1]
read = lambda name: set((here / name).read_text().split())
words, common = read('words.txt'), read('common.txt')
package = Path(sys.argv[1])

def sizes(kinds):
    """The smallest SCOWL size each word is in (10 = very common, 70 = rare)."""
    found = {}
    for kind in kinds:
        for file in package.glob(f'{kind}-words-*.json'):
            size = int(file.stem.rsplit('-', 1)[1])
            for w in json.loads(file.read_text()):
                found[w] = min(found.get(w, 99), size)
    return found
american, british = sizes(['english', 'american']), sizes(['british'])
often = lambda w: zipf_frequency(w, 'en', 'large')
allowed = lambda w: w in words and w not in NOT_THESE and (w in FINE or not NEVER.match(w))

def known(w):
    size, uk, f = american.get(w, 99), british.get(w, 99), often(w)
    if len(w) <= 4:
        return w in SHORT
    if len(w) == 5:
        return w not in NOT_FIVE and (size <= 60 and f >= 1.9 or uk <= 50 and f >= 2.3)
    return size <= 40 or size <= 55 and f >= 1.7 or size <= 60 and f >= 2.1 or uk <= 50 and f >= 2.0

def endings(w):
    out = [w + e for e in ('s', 'es', 'ed', 'ing', 'er', 'ers', 'y')] + [w + w[-1] + e for e in ('ed', 'ing', 'er', 'ers')]
    if w.endswith('e'):
        out += [w + 'd', w + 'r', w + 'rs', w[:-1] + 'ing']
    if w.endswith('y'):
        out += [w[:-1] + e for e in ('ies', 'ied', 'ier', 'iest')]
    return out

new = {w for w in words - common if allowed(w) and known(w)} | {w for w in MORE if allowed(w)}
new |= {e for w in new if len(w) >= 3 for e in endings(w) if allowed(e) and (american.get(e, 99) <= 70 or often(e) >= 1.5)}
everyday = sorted(common | new)
(here / 'everyday.txt').write_text('\n'.join(everyday) + '\n')
print(f'{len(everyday)} words written to everyday.txt ({len(common)} of them common)')
