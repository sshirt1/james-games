# Makes dragon-speller/voice/<word>.bin: each word at a normal speed, slowly, and in its sentence (the file is described in voice.js).
# The voice is Kokoro v0.19 (Apache 2.0). Whisper listens to every take, and one it hears as another word is made again another way.
# In an empty folder (not in the repo): python3 -m venv v; v/bin/pip install 'sherpa-onnx<2' numpy lameenc   (and ffmpeg with rubberband)
#   from github.com/k2-fsa/sherpa-onnx/releases unpack kokoro-en-v0_19.tar.bz2 (tts-models) and sherpa-onnx-whisper-small.en.tar.bz2 (asr-models)
#   sent.json: SENTENCES from sentences.js as JSON. extra.txt: other words, one a line, that get no sentence.
#   v/bin/python make-voice.py 0 & … 1 & … 2 & … 3 &      (4 at once, about 1 word a second in all; words already in out/ are skipped)
# Then copy out/*.bin to dragon-speller/voice/ and read log*.txt: a 0 is a word that was never heard right (often only a sound-alike).
# Last, listen to the finished files too: a take that's clear when fresh can turn into another word as an mp3 or when stretched (beach!).
# Words that never came out right (read, end, ease, hence, bidder…) have no recording on purpose: the device says them.
import sherpa_onnx as S, numpy as np, glob, re
K='kokoro-en-v0_19/'; W='sherpa-onnx-whisper-small.en/small.en-'
def tts(): return S.OfflineTts(S.OfflineTtsConfig(model=S.OfflineTtsModelConfig(kokoro=S.OfflineTtsKokoroModelConfig(model=K+'model.onnx',voices=K+'voices.bin',tokens=K+'tokens.txt',data_dir=K+'espeak-ng-data'),num_threads=1)))
def asr(): return S.OfflineRecognizer.from_whisper(encoder=W+'encoder.int8.onnx',decoder=W+'decoder.int8.onnx',tokens=W+'tokens.txt',num_threads=1)
def trim(a,sr,pad=.06):
    a=np.asarray(a,dtype=np.float32); f=int(sr*.01); e=np.array([np.sqrt((a[i:i+f]**2).mean()) for i in range(0,len(a)-f,f)]); t=max(e.max()*.012,1e-4); i=np.where(e>t)[0]
    if not len(i): return a
    p=int(pad*sr); s=max(0,i[0]*f-p); n=min(len(a),(i[-1]+1)*f+p); a=a[s:n].copy(); k=int(.01*sr); a[:k]*=np.linspace(0,1,k); a[-k:]*=np.linspace(1,0,k); return a*(.85/max(1e-3,np.abs(a).max()))
def hear(r,a,sr):
    s=r.create_stream(); z=np.zeros(int(sr*.4),dtype=np.float32); s.accept_waveform(sr,np.concatenate([z,a,z])); r.decode_stream(s); return re.sub(r"[^a-z' -]",'',s.result.text.lower()).strip()
import sys,json,os,struct,time,lameenc; from lib import *
sh=int(sys.argv[1]); os.nice(5); OUT='out/'; os.makedirs(OUT,exist_ok=True)
sent=json.load(open('sent.json')); ws=list(sent)+open('extra.txt').read().split(); ws=[w for i,w in enumerate(ws) if i%4==sh]
key=lambda x: re.sub('[^a-z]','',x)
t=tts(); r=asr(); log=open(f'log{sh}.txt','a')
def mp3(a,sr):
    e=lameenc.Encoder(); e.set_bit_rate(40); e.set_in_sample_rate(sr); e.set_out_sample_rate(sr); e.set_channels(1); e.set_quality(2); e.silence(); p=(np.clip(a,-1,1)*32000).astype(np.int16).tobytes(); return bytes(e.encode(p)+e.flush())
def stretch(a,sr,k): return trim(np.frombuffer(subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(sr),'-ac','1','-i','-','-af',f'rubberband=tempo={k}:transients=crisp','-f','f32le','-'],input=np.asarray(a,dtype=np.float32).tobytes(),capture_output=True,check=True).stdout,dtype=np.float32),sr)
def gen(txt,sid,sp): g=t.generate(txt,sid=sid,speed=sp); return trim(g.samples,g.sample_rate),g.sample_rate
def first(cands,want):
    keep=None; hs=[]
    for f in cands:
        a,sr=f(); h=hear(r,a,sr); hs.append(h); keep=keep or (a,sr)
        if key(h)==key(want): return a,sr,1,hs
    return *keep,0,hs
for w in ws:
    f=OUT+w+'.bin'
    if os.path.exists(f): continue
    c=w.capitalize()+'.'; parts=[]
    def add(k,x): parts.append(mp3(x[0],x[1])); print(w,k,x[2],'|'.join(x[3]),sep='\t',file=log,flush=True)
    n=first([lambda v=v,sp=sp: gen(c,v,sp) for v,sp in ((1,.8),(0,.8),(1,.7),(0,.7))],w); add(0,n)
    def slow(sid,sp,k): a,sr=gen(c,sid,sp); return stretch(a,sr,k),sr
    add(1,first([lambda: (stretch(n[0],n[1],.52),n[1]),lambda: slow(1,.72,.6),lambda: slow(0,.75,.55)],w))
    if w in sent: add(2,first([lambda: gen(sent[w],1,.88),lambda: gen(sent[w],0,.88)],sent[w].lower()))
    while len(parts)<3: parts.append(b'')
    open(f+'~','wb').write(struct.pack('<3H',*map(len,parts))+b''.join(parts)); os.rename(f+'~',f)
