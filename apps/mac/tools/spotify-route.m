// Only the dedicated Connect process feeds this private stereo route.
#import <Foundation/Foundation.h>
#import <CoreAudio/CoreAudio.h>
#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>
#include <stdatomic.h>
#include <libproc.h>
#include <signal.h>
#include <mach/mach_time.h>

static _Atomic float target;
static _Atomic unsigned long long deadline;
static atomic_bool signalSeen, running;
static float gain, increment, previous;
static double rate;
static uint64_t ticksPerMs;
static atomic_uint fadeMs;

static BOOL readProp(AudioObjectID object, UInt32 selector, UInt32 scope, void *data, UInt32 size) {
    AudioObjectPropertyAddress addr = {selector,scope,0};
    return AudioObjectGetPropertyData(object,&addr,0,NULL,&size,data)==noErr;
}
static NSString *nameOf(AudioObjectID device, UInt32 selector) {
    CFStringRef s = NULL;
    if (!readProp(device,selector,kAudioObjectPropertyScopeGlobal,&s,sizeof s)) return nil;
    return CFBridgingRelease(s);
}
static UInt32 channels(AudioObjectID device, UInt32 scope) {
    AudioObjectPropertyAddress addr = {kAudioDevicePropertyStreamConfiguration,scope,0};
    UInt32 size = 0, count = 0;
    if (AudioObjectGetPropertyDataSize(device,&addr,0,NULL,&size)) return UINT32_MAX;
    AudioBufferList *b = calloc(1,size);
    if (!b || AudioObjectGetPropertyData(device,&addr,0,NULL,&size,b)) count = UINT32_MAX;
    else for (UInt32 i=0;i<b->mNumberBuffers;i++) count+=b->mBuffers[i].mNumberChannels;
    free(b);
    return count;
}
static AudioObjectID systemOutput(void) {
    AudioObjectID dev=0;
    readProp(kAudioObjectSystemObject,kAudioHardwarePropertyDefaultOutputDevice,kAudioObjectPropertyScopeGlobal,&dev,sizeof dev);
    return dev;
}
static AudioObjectID resolve(NSString *label) {
    if (!label.length) return systemOutput();
    AudioObjectPropertyAddress addr={kAudioHardwarePropertyDevices,kAudioObjectPropertyScopeGlobal,0};
    UInt32 n=0;
    if (AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,&addr,0,NULL,&n)) return 0;
    AudioObjectID *ids=calloc(1,n), result=0;
    if (ids && !AudioObjectGetPropertyData(kAudioObjectSystemObject,&addr,0,NULL,&n,ids)) {
        for (UInt32 i=0;i<n/sizeof(AudioObjectID);i++) {
            if (![nameOf(ids[i],kAudioObjectPropertyName) isEqualToString:label] || channels(ids[i],kAudioObjectPropertyScopeOutput)!=2) continue;
            if (result) { result=0; break; }
            result=ids[i];
        }
    }
    free(ids);
    return result;
}
// Connect runs a dedicated Chrome profile. A bundle-ID tap here would
// capture unrelated browser tabs. Match only descendants of our own process.
static BOOL ownedBy(pid_t pid, pid_t parent) {
    for (int i=0; i<8 && pid>1; i++) {
        if (pid==parent) return YES;
        struct proc_bsdinfo info={0};
        if (proc_pidinfo(pid,PROC_PIDTBSDINFO,0,&info,sizeof(info))!=sizeof(info)) return NO;
        pid=info.pbi_ppid;
    }
    return NO;
}
static NSArray<NSNumber *> *spotifyProcesses(pid_t receiver) {
    AudioObjectPropertyAddress addr={kAudioHardwarePropertyProcessObjectList,kAudioObjectPropertyScopeGlobal,0};
    UInt32 size=0;
    if (AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,&addr,0,NULL,&size)) return @[];
    NSMutableArray *result=[NSMutableArray array];
    AudioObjectID *ids=calloc(1,size);
    if (ids && !AudioObjectGetPropertyData(kAudioObjectSystemObject,&addr,0,NULL,&size,ids)) {
        for (UInt32 i=0;i<size/sizeof(AudioObjectID);i++) {
            pid_t pid=0;
            if (readProp(ids[i],kAudioProcessPropertyPID,kAudioObjectPropertyScopeGlobal,&pid,sizeof(pid))
                && ownedBy(pid, receiver)) [result addObject:@(ids[i])];
        }
    }
    free(ids);
    return result;
}
static UInt32 frames(const AudioBufferList *b) {
    if (!b || (b->mNumberBuffers!=1 && b->mNumberBuffers!=2)) return 0;
    UInt32 stride=2/b->mNumberBuffers;
    for (UInt32 i=0;i<b->mNumberBuffers;i++) {
        if (!b->mBuffers[i].mData || b->mBuffers[i].mNumberChannels!=stride ||
            b->mBuffers[i].mDataByteSize!=b->mBuffers[0].mDataByteSize) return 0;
    }
    return b->mBuffers[0].mDataByteSize/(stride*sizeof(float));
}
// Same soft ceiling as engine/audio/graph.ts. The process tap runs outside Web Audio.
static inline float bounded(float sample) {
    const float knee = 0.70794578f; // −3 dBFS
    const float span = 0.89125094f - knee; // −1 dBFS
    float magnitude = fabsf(sample);
    if (!isfinite(sample)) return 0;
    if (magnitude <= knee) return sample;
    return copysignf(knee + span * tanhf((magnitude - knee) / span), sample);
}
static OSStatus play(AudioDeviceID d,const AudioTimeStamp *now,const AudioBufferList *input,
                     const AudioTimeStamp *it,AudioBufferList *output,const AudioTimeStamp *ot,void *context) {
    UInt32 count=frames(input);
    if (!count || count!=frames(output)) return noErr;
    running=true;
    float to=target;
    if (mach_absolute_time()>deadline) { gain=0; to=0; }
    if (to==0 && fadeMs==0) gain=0;
    if (to!=previous) {
        increment=fabsf(to-gain)/fmax(1,rate*fadeMs/1000);
        previous=to;
    }
    BOOL audible=NO;
    for (UInt32 i=0;i<count;i++) {
        gain += fminf(increment,fmaxf(-increment,to-gain));
        for (UInt32 c=0;c<2;c++) {
            const AudioBuffer *src=&input->mBuffers[c%input->mNumberBuffers];
            AudioBuffer *dst=&output->mBuffers[c%output->mNumberBuffers];
            float sample=((float*)src->mData)[i*src->mNumberChannels+c%src->mNumberChannels];
            if (fabsf(sample)>0.0002f) audible=YES;
            ((float*)dst->mData)[i*dst->mNumberChannels+c%dst->mNumberChannels]=bounded(sample*gain);
        }
    }
    if (audible) signalSeen=true;
    return noErr;
}
static int fail(const char *msg) { printf("error %s\n",msg); return 1; }
// The output or a permission has to change at the Mac first. The show doesn't try these again by itself.
static int manual(const char *msg) { printf("manual %s\n",msg); return 1; }
int main(int argc,char **argv) {
  @autoreleasepool {
    setbuf(stdout,NULL);
    if (argc!=3) return 1;
    AudioObjectID out=resolve(@(argv[1]));
    NSString *uid=nameOf(out,kAudioDevicePropertyDeviceUID);
    UInt32 transport=0;
    readProp(out,kAudioDevicePropertyTransportType,kAudioObjectPropertyScopeGlobal,&transport,sizeof transport);
    if (!strcmp(argv[2],"--check-output")) {
        printf("%s %u %u\n",uid.UTF8String,channels(out,kAudioObjectPropertyScopeInput),channels(out,kAudioObjectPropertyScopeOutput));
        return 0;
    }
    if (!out || !uid || channels(out,kAudioObjectPropertyScopeInput)!=0 || channels(out,kAudioObjectPropertyScopeOutput)!=2)
        return manual("Tria una sortida estèreo sense entrada de micròfon.");
    // Shared output is for built-in laptop rehearsal only. Keep the PA away from the system default.
    BOOL monitor=transport==kAudioDeviceTransportTypeBuiltIn && [uid isEqualToString:@"BuiltInSpeakerDevice"];
    if (!monitor && systemOutput()==out) return manual("Tria els altaveus del Mac a macOS i la taula a Quina.");
    pid_t receiver=atoi(argv[2]);
    if (receiver<2 || !ownedBy(receiver,getppid())) return fail("Receptor de Spotify no vàlid.");
    NSArray *sources=spotifyProcesses(receiver);
    for (int i=0; !sources.count && i<50; i++) {
        usleep(100000);
        sources=spotifyProcesses(receiver);
    }
    if (!sources.count) return fail("No s’ha trobat la sortida del receptor.");
    CATapDescription *tap=[[CATapDescription alloc] initStereoMixdownOfProcesses:sources];
    tap.privateTap=YES;
    tap.muteBehavior=CATapMuted;
    tap.name=@"Quina · Spotify";
    AudioObjectID tapID=0, device=0;
    if (AudioHardwareCreateProcessTap(tap,&tapID)) return manual("Cal permetre l’àudio del sistema al Mac.");
    NSDictionary *desc=@{ @kAudioAggregateDeviceUIDKey:NSUUID.UUID.UUIDString,
      @kAudioAggregateDeviceNameKey:@"Quina · Spotify", @kAudioAggregateDeviceIsPrivateKey:@YES,
      @kAudioAggregateDeviceMainSubDeviceKey:uid,
      @kAudioAggregateDeviceSubDeviceListKey:@[@{ @kAudioSubDeviceUIDKey:uid }],
      @kAudioAggregateDeviceTapListKey:@[@{ @kAudioSubTapUIDKey:tap.UUID.UUIDString, @kAudioSubTapDriftCompensationKey:@YES }]
    };
    AudioDeviceIOProcID proc=NULL;
    mach_timebase_info_data_t tb;
    mach_timebase_info(&tb);
    ticksPerMs=1000000ULL*tb.denom/tb.numer;
    if (AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)desc,&device) ||
        channels(device,kAudioObjectPropertyScopeInput)!=2 ||
        !readProp(device,kAudioDevicePropertyNominalSampleRate,kAudioObjectPropertyScopeGlobal,&rate,sizeof rate) ||
        AudioDeviceCreateIOProcID(device,play,NULL,&proc) || AudioDeviceStart(device,proc))
        return manual("No s’ha pogut aïllar Spotify. Revisa els permisos d’àudio.");
    for (int i=0;i<60 && !running;i++) usleep(25000);
    if (!running) return fail("No arriba àudio de Spotify al Mac.");
    puts(monitor ? "monitor" : "ready");
    char line[80];
    while (fgets(line,sizeof line,stdin)) {
      float to; unsigned ms;
      if (sscanf(line,"%f %u",&to,&ms)!=2 || !(to>=0 && to<=1) || ms>3000) break;
      if (!monitor && systemOutput()==out) { target=0; puts("manual Separa la sortida de macOS de la taula."); break; }
      if (![sources isEqualToArray:spotifyProcesses(receiver)]) {
          target=0; puts("error Ha canviat el procés d’àudio del receptor."); break;
      }
      fadeMs=ms; target=to;
      deadline=mach_absolute_time()+ticksPerMs*1300;
      puts(atomic_exchange(&signalSeen,false) ? "audio" : "quiet");
    }
    // Keep the tap muted while the supervisor closes its browser. A normal
    // shutdown must not briefly hand playback back to the system speakers.
    fadeMs=0; target=0;
    for (int i=0; i<75 && kill(receiver,0)==0; i++) usleep(20000);
    AudioDeviceStop(device,proc);
    AudioDeviceDestroyIOProcID(device,proc);
    AudioHardwareDestroyAggregateDevice(device);
    AudioHardwareDestroyProcessTap(tapID);
  }
  return 0;
}
