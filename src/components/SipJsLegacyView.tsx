import { useCallback, useEffect, useRef, useState } from 'react';
import { UA, version as sipJsVersion } from 'sip.js-legacy';
import type { Session } from 'sip.js-legacy';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  useSipJsLegacyOptions,
  type SipJsLegacyOptions,
} from '@/atoms/sipJsLegacyOptions';
import {
  extractTracedMessage,
  parseSipMessage,
  type ReinviteIndex,
  type SipTraceEntry,
  toPlainRtpAvp,
} from '@/lib/sipTrace';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { cn } from '@/lib/utils';

type LogEvent = { id: number; at: string; level: string; text: string };
type CallState =
  | 'idle'
  | 'ringing'
  | 'connecting'
  | 'connected'
  | 'held'
  | 'ended';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.telnyx.com:3478' },
  {
    urls: 'turn:turn.telnyx.com:3478?transport=tcp',
    username: 'testuser',
    credential: 'testpassword',
  },
];

const MEDIA = { constraints: { audio: true, video: false } };

const stringify = (content: unknown) => {
  if (content instanceof Error) return `${content.name}: ${content.message}`;
  if (typeof content === 'string') return content;
  try {
    return JSON.stringify(content);
  } catch {
    return String(content);
  }
};

// A frame that explains a drop: an SDP the browser cannot apply, or a BYE/4xx
// with a Reason. Used to colour the row and to write the verdict line.
const verdictFor = (entry: SipTraceEntry): string | null => {
  if (entry.reason) return `Reason: ${entry.reason}`;
  if (!entry.sdp || entry.sdp.webrtcCompatible) return null;
  const what = `${entry.sdp.proto ?? 'no m=audio'}${entry.sdp.fingerprint ? '' : ', no DTLS fingerprint'}${entry.sdp.iceUfrag ? '' : ', no ICE'}`;
  if (
    entry.direction === 'received' &&
    entry.statusCode === 200 &&
    entry.isReinvite
  ) {
    return `Browser cannot apply this answer (${what}); SIP.js 0.15 then sends BYE cause=488 "Not Acceptable Here"`;
  }
  if (
    entry.direction === 'received' &&
    entry.method === 'INVITE' &&
    entry.isReinvite
  ) {
    return `Browser cannot apply this offer (${what}); SIP.js 0.15 answers 488`;
  }
  return `Not a WebRTC description (${what})`;
};

const TraceRow = ({ entry }: { entry: SipTraceEntry }) => {
  const [open, setOpen] = useState(false);
  const verdict = verdictFor(entry);
  const sdp = entry.sdp;
  return (
    <div
      className={cn(
        'border-b p-2 text-xs font-mono',
        verdict && 'bg-red-950/40',
      )}
      data-testid="sipjs-legacy-trace-row"
    >
      <button
        type="button"
        className="flex w-full flex-wrap items-center gap-2 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="text-gray-500">
          {format(new Date(entry.at), 'HH:mm:ss.SSS')}
        </span>
        <span>{entry.direction === 'sent' ? '→' : '←'}</span>
        <span className="font-semibold">{entry.firstLine}</span>
        {entry.cseq && <span className="text-gray-500">CSeq {entry.cseq}</span>}
        {entry.isReinvite && <Badge variant="secondary">re-INVITE</Badge>}
        {sdp && (
          <Badge variant={sdp.webrtcCompatible ? 'outline' : 'destructive'}>
            {sdp.proto} · {sdp.mediaDirection}
            {sdp.fingerprint ? ' · DTLS' : ''}
            {sdp.iceUfrag ? ` · ICE(${sdp.candidates})` : ''}
            {sdp.bundle ? ' · BUNDLE' : ''}
          </Badge>
        )}
      </button>
      {verdict && <div className="mt-1 text-red-400">{verdict}</div>}
      {sdp && open && (
        <div className="mt-1 text-gray-400">
          codecs: {sdp.codecs.join(', ')}
        </div>
      )}
      {open && (
        <pre className="mt-2 whitespace-pre-wrap break-all text-gray-300">
          {entry.raw}
        </pre>
      )}
    </div>
  );
};

const SipJsLegacyView = () => {
  const [options, setOptions] = useSipJsLegacyOptions();
  const [registered, setRegistered] = useState(false);
  const [running, setRunning] = useState(false);
  const [callState, setCallState] = useState<CallState>('idle');
  const [trace, setTrace] = useState<SipTraceEntry[]>([]);
  const [events, setEvents] = useState<LogEvent[]>([]);

  const uaRef = useRef<UA | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nextIdRef = useRef(1);
  const reinvitesRef = useRef<ReinviteIndex>(new Map());
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);
  const eventIdRef = useRef(1);
  // One-shot: the next remote answer SIP.js applies is rewritten to plain
  // RTP/AVP, as if Telnyx had answered the re-INVITE without DTLS/ICE.
  const simulatePlainAnswerRef = useRef(false);

  const addEvent = useCallback((level: string, text: string) => {
    setEvents((prev) => [
      { id: eventIdRef.current++, at: new Date().toISOString(), level, text },
      ...prev,
    ]);
  }, []);

  const attachRemoteAudio = useCallback((session: Session) => {
    const sdh = session.sessionDescriptionHandler as unknown as
      | { peerConnection?: RTCPeerConnection }
      | undefined;
    const pc = sdh?.peerConnection;
    if (!pc || !audioRef.current) return;
    const stream = new MediaStream();
    pc.getReceivers().forEach((r) => r.track && stream.addTrack(r.track));
    audioRef.current.srcObject = stream;
    audioRef.current.play().catch(() => undefined);
  }, []);

  const trackSession = useCallback(
    (session: Session, direction: 'inbound' | 'outbound') => {
      sessionRef.current = session;
      setCallState(direction === 'inbound' ? 'ringing' : 'connecting');
      addEvent('call', `${direction} call ${session.id ?? ''}`);

      session.on('accepted', () => {
        setCallState('connected');
        addEvent('call', 'accepted');
        attachRemoteAudio(session);
      });
      session.on('reinvite', () =>
        addEvent('call', 'incoming re-INVITE (platform initiated)'),
      );
      session.on('reinviteAccepted', () => {
        addEvent('call', 're-INVITE completed');
        attachRemoteAudio(session);
      });
      session.on('reinviteFailed', () => addEvent('error', 're-INVITE failed'));
      session.on('renegotiationError', (e: unknown) =>
        addEvent('error', `renegotiationError: ${stringify(e)}`),
      );
      session.on('bye', () => addEvent('call', 'BYE'));
      session.on('failed', (_msg: unknown, cause: unknown) =>
        addEvent('error', `failed: ${stringify(cause)}`),
      );
      session.on('terminated', (_msg: unknown, cause: unknown) => {
        addEvent('call', `terminated${cause ? `: ${stringify(cause)}` : ''}`);
        setCallState('ended');
        if (sessionRef.current === session) sessionRef.current = null;
      });
    },
    [addEvent, attachRemoteAudio],
  );

  const stop = useCallback(() => {
    const ua = uaRef.current;
    uaRef.current = null;
    sessionRef.current = null;
    if (ua) ua.stop();
    setRegistered(false);
    setRunning(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = () => {
    if (!options.username || !options.password) {
      toast.error('Username and password are required');
      return;
    }
    stop();
    reinvitesRef.current = new Map();

    const ua = new UA({
      uri: `sip:${options.username}@${options.domain}`,
      authorizationUser: options.username,
      password: options.password,
      register: true,
      transportOptions: { wsServers: [options.wsServer], traceSip: true },
      sessionDescriptionHandlerFactoryOptions: {
        constraints: MEDIA.constraints,
        modifiers: [
          (description: RTCSessionDescriptionInit) => {
            if (
              !simulatePlainAnswerRef.current ||
              description.type !== 'answer' ||
              !description.sdp
            ) {
              return Promise.resolve(description);
            }
            simulatePlainAnswerRef.current = false;
            const sdp = toPlainRtpAvp(description.sdp);
            const mLine = sdp
              .split(/\r?\n/)
              .find((l) => l.startsWith('m=audio'));
            addEvent(
              'warn',
              `simulation: 200 OK answer rewritten before setRemoteDescription (${mLine})`,
            );
            return Promise.resolve({ ...description, sdp });
          },
        ],
        peerConnectionOptions: {
          rtcConfiguration: { iceServers: ICE_SERVERS },
        },
      },
      log: {
        builtinEnabled: false,
        connector: (level, category, _label, content) => {
          const traced = extractTracedMessage(content);
          if (traced) {
            const entry = parseSipMessage(
              traced.raw,
              traced.direction,
              nextIdRef.current++,
              reinvitesRef.current,
            );
            setTrace((prev) => [entry, ...prev]);
            return;
          }
          if (level === 'error' || level === 'warn') {
            addEvent(level, `${category}: ${stringify(content)}`);
          }
        },
      },
    });

    ua.on('registered', () => {
      setRegistered(true);
      addEvent('ua', 'registered');
    });
    ua.on('unregistered', () => {
      setRegistered(false);
      addEvent('ua', 'unregistered');
    });
    ua.on('registrationFailed', (_res: unknown, cause: unknown) => {
      setRegistered(false);
      addEvent('error', `registration failed: ${stringify(cause)}`);
      toast.error(`Registration failed: ${stringify(cause)}`);
    });
    ua.on('invite', (session) => {
      trackSession(session, 'inbound');
      if (optionsRef.current.autoAnswer) {
        session.accept({ sessionDescriptionHandlerOptions: MEDIA });
      } else {
        toast('Incoming call');
      }
    });

    uaRef.current = ua;
    setRunning(true);
    addEvent('ua', `SIP.js ${sipJsVersion} started, ${options.wsServer}`);
  };

  const withSession = (fn: (s: Session) => void) => () => {
    const s = sessionRef.current;
    if (!s) return;
    try {
      fn(s);
    } catch (e) {
      addEvent('error', stringify(e));
      toast.error(stringify(e));
    }
  };

  const holdWithPlainAnswer = () => {
    const s = sessionRef.current;
    if (!s) return;
    simulatePlainAnswerRef.current = true;
    try {
      s.hold();
      setCallState('held');
    } catch (e) {
      simulatePlainAnswerRef.current = false;
      addEvent('error', stringify(e));
    }
  };

  const dial = () => {
    const ua = uaRef.current;
    if (!ua || !options.destination) return;
    const target = options.destination.includes('@')
      ? options.destination
      : `sip:${options.destination}@${options.domain}`;
    const session = ua.invite(target, {
      sessionDescriptionHandlerOptions: MEDIA,
    });
    trackSession(session, 'outbound');
  };

  const download = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            sipJsVersion,
            userAgent: navigator.userAgent,
            exportedAt: new Date().toISOString(),
            trace: [...trace].reverse(),
            events: [...events].reverse(),
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sipjs-${sipJsVersion}-trace-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const field = (
    key: keyof SipJsLegacyOptions,
    label: string,
    type = 'text',
  ) => (
    <div className="space-y-1">
      <Label htmlFor={`sipjs-legacy-${key}`}>{label}</Label>
      <Input
        id={`sipjs-legacy-${key}`}
        data-testid={`sipjs-legacy-${key}`}
        type={type}
        value={String(options[key])}
        onChange={(e) => setOptions((f) => ({ ...f, [key]: e.target.value }))}
      />
    </div>
  );

  const inCall = callState === 'connected' || callState === 'held';

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>SIP.js {sipJsVersion} (legacy UA)</CardTitle>
          <CardDescription>
            Plain SIP.js over wss://sip.telnyx.com with a SIP credential, using
            the legacy <code>UA</code>/<code>Session</code> API. Hold uses{' '}
            <code>session.hold()</code>, which sends a re-INVITE with{' '}
            <code>a=sendonly</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {field('username', 'SIP username')}
          {field('password', 'SIP password', 'password')}
          {field('domain', 'SIP domain')}
          {field('wsServer', 'WebSocket server')}
          <div className="flex items-center gap-2">
            <Switch
              id="sipjs-legacy-autoanswer"
              checked={options.autoAnswer}
              onCheckedChange={(v) => {
                setOptions((f) => ({ ...f, autoAnswer: v }));
              }}
            />
            <Label htmlFor="sipjs-legacy-autoanswer">
              Auto-answer incoming
            </Label>
          </div>
          <div className="text-sm">
            Status:{' '}
            <Badge variant={registered ? 'default' : 'secondary'}>
              {registered ? 'registered' : running ? 'connecting' : 'stopped'}
            </Badge>{' '}
            Call: <Badge variant="outline">{callState}</Badge>
          </div>
        </CardContent>
        <CardFooter className="gap-2">
          <Button data-testid="sipjs-legacy-start" onClick={start}>
            {running ? 'Restart' : 'Register'}
          </Button>
          <Button variant="outline" onClick={stop} disabled={!running}>
            Stop
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Call</CardTitle>
          <CardDescription>
            Answer the agent leg here, then trigger hold re-INVITEs from this
            page or platform re-INVITEs (conference moves) from Call Control.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {field('destination', 'Dial (number, user or sip: URI)')}
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={dial} disabled={!registered || inCall}>
              Dial
            </Button>
            <Button
              onClick={withSession((s) =>
                (s as unknown as { accept: (o: unknown) => void }).accept({
                  sessionDescriptionHandlerOptions: MEDIA,
                }),
              )}
              disabled={callState !== 'ringing'}
            >
              Answer
            </Button>
            <Button
              data-testid="sipjs-legacy-hold"
              variant="outline"
              disabled={callState !== 'connected'}
              onClick={withSession((s) => {
                s.hold();
                setCallState('held');
              })}
            >
              Hold (re-INVITE sendonly)
            </Button>
            <Button
              data-testid="sipjs-legacy-hold-simulate"
              variant="outline"
              className="col-span-2"
              disabled={callState !== 'connected'}
              onClick={holdWithPlainAnswer}
            >
              Hold, simulate plain RTP/AVP answer
            </Button>
            <Button
              variant="outline"
              disabled={callState !== 'held'}
              onClick={withSession((s) => {
                s.unhold();
                setCallState('connected');
              })}
            >
              Unhold
            </Button>
            <Button
              variant="outline"
              disabled={!inCall}
              onClick={withSession((s) => s.reinvite())}
            >
              Plain re-INVITE
            </Button>
            <Button
              variant="destructive"
              disabled={callState === 'idle' || callState === 'ended'}
              onClick={withSession((s) => s.terminate())}
            >
              Hangup
            </Button>
          </div>
          <audio ref={audioRef} autoPlay />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Events</CardTitle>
          <CardDescription>
            Session events plus SIP.js warnings and errors (SDP rejections show
            here).
          </CardDescription>
        </CardHeader>
        <CardContent className="h-[320px] overflow-y-auto text-xs font-mono">
          {events.map((e) => (
            <div
              key={e.id}
              className={cn(
                'border-b py-1',
                (e.level === 'error' || e.level === 'warn') && 'text-red-400',
              )}
            >
              <span className="text-gray-500">
                {format(new Date(e.at), 'HH:mm:ss.SSS')}
              </span>{' '}
              {e.text}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="md:col-span-3">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>SIP trace</CardTitle>
            <CardDescription>
              Every frame on the WebSocket. re-INVITEs and their 200 OK/ACK are
              labelled; red rows carry an SDP the browser cannot apply or a
              Reason header. Click a row for the raw message.
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={download}
              disabled={!trace.length}
            >
              Download JSON
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setTrace([]);
                setEvents([]);
              }}
            >
              Clear
            </Button>
          </div>
        </CardHeader>
        <CardContent className="max-h-[600px] overflow-y-auto">
          {trace.map((entry) => (
            <TraceRow key={entry.id} entry={entry} />
          ))}
        </CardContent>
      </Card>
    </div>
  );
};

export default SipJsLegacyView;
