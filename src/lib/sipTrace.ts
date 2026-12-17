export type SipTraceDirection = 'sent' | 'received';

export type SdpSummary = {
  proto: string | null;
  port: string | null;
  codecs: string[];
  mediaDirection: 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive';
  fingerprint: boolean;
  setup: string | null;
  iceUfrag: boolean;
  candidates: number;
  bundle: boolean;
  rtcpMux: boolean;
  // What a browser RTCPeerConnection needs to accept the description:
  // a secure AVPF profile, a DTLS fingerprint and ICE credentials.
  webrtcCompatible: boolean;
};

export type SipTraceEntry = {
  id: number;
  at: string;
  direction: SipTraceDirection;
  firstLine: string;
  method: string | null;
  statusCode: number | null;
  cseq: string | null;
  cseqMethod: string | null;
  callId: string | null;
  reason: string | null;
  inDialog: boolean;
  isReinvite: boolean;
  sdp: SdpSummary | null;
  raw: string;
};

const COMPACT_HEADERS: Record<string, string> = {
  i: 'call-id',
  f: 'from',
  t: 'to',
  c: 'content-type',
  l: 'content-length',
  m: 'contact',
  v: 'via',
};

const parseHeaders = (headerBlock: string[]) => {
  const headers: Record<string, string[]> = {};
  for (const line of headerBlock) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const rawName = line.slice(0, idx).trim().toLowerCase();
    const name = COMPACT_HEADERS[rawName] ?? rawName;
    (headers[name] ??= []).push(line.slice(idx + 1).trim());
  }
  return headers;
};

export const summarizeSdp = (sdp: string): SdpSummary => {
  const lines = sdp.split(/\r?\n/).map((l) => l.trim());
  const audio = lines.find((l) => l.startsWith('m=audio'));
  const [, port = null, proto = null] = audio ? audio.split(/\s+/) : [];
  const codecs = lines
    .filter((l) => l.startsWith('a=rtpmap:'))
    .map((l) => l.split(/\s+/)[1] ?? '')
    .filter(Boolean);
  const directionAttr = lines.find((l) =>
    /^a=(sendrecv|sendonly|recvonly|inactive)$/.test(l),
  );
  const fingerprint = lines.some((l) => l.startsWith('a=fingerprint:'));
  const setupLine = lines.find((l) => l.startsWith('a=setup:'));
  const iceUfrag = lines.some((l) => l.startsWith('a=ice-ufrag:'));
  const secureAvpf = !!proto && /SAVPF/.test(proto);

  return {
    proto,
    port,
    codecs,
    mediaDirection: (directionAttr?.slice(2) ??
      'sendrecv') as SdpSummary['mediaDirection'],
    fingerprint,
    setup: setupLine ? setupLine.slice('a=setup:'.length) : null,
    iceUfrag,
    candidates: lines.filter((l) => l.startsWith('a=candidate:')).length,
    bundle: lines.some((l) => l.startsWith('a=group:BUNDLE')),
    rtcpMux: lines.some((l) => l === 'a=rtcp-mux'),
    webrtcCompatible: secureAvpf && fingerprint && iceUfrag,
  };
};

// Tracks which INVITE transactions are re-INVITEs so their responses can be
// labelled too: keyed by Call-ID + CSeq.
export type ReinviteIndex = Map<string, boolean>;

export const parseSipMessage = (
  raw: string,
  direction: SipTraceDirection,
  id: number,
  reinvites: ReinviteIndex,
  at: Date = new Date(),
): SipTraceEntry => {
  const normalized = raw.replace(/\r\n/g, '\n');
  const splitAt = normalized.indexOf('\n\n');
  const head = splitAt === -1 ? normalized : normalized.slice(0, splitAt);
  const body = splitAt === -1 ? '' : normalized.slice(splitAt + 2);
  const [firstLine = '', ...headerLines] = head.split('\n');
  const headers = parseHeaders(headerLines);

  const statusMatch = /^SIP\/2\.0\s+(\d{3})/.exec(firstLine);
  const statusCode = statusMatch ? Number(statusMatch[1]) : null;
  const method = statusCode === null ? (firstLine.split(' ')[0] ?? null) : null;
  const cseq = headers['cseq']?.[0] ?? null;
  const cseqMethod = cseq?.split(/\s+/)[1] ?? null;
  const callId = headers['call-id']?.[0] ?? null;
  const toHeader = headers['to']?.[0] ?? '';
  const inDialog = /;\s*tag=/i.test(toHeader);
  const key = `${callId} ${cseq}`;

  let isReinvite = false;
  if (method === 'INVITE') {
    isReinvite = inDialog;
    reinvites.set(key, isReinvite);
  } else if (
    method === 'ACK' ||
    (statusCode !== null && cseqMethod === 'INVITE')
  ) {
    const ackKey =
      method === 'ACK' ? `${callId} ${cseq?.replace('ACK', 'INVITE')}` : key;
    isReinvite = reinvites.get(ackKey) ?? false;
  }

  const contentType = headers['content-type']?.[0] ?? '';
  const sdp =
    body.trim() && /application\/sdp/i.test(contentType)
      ? summarizeSdp(body)
      : null;

  return {
    id,
    at: at.toISOString(),
    direction,
    firstLine,
    method,
    statusCode,
    cseq,
    cseqMethod,
    callId,
    reason: headers['reason']?.[0] ?? null,
    inDialog,
    isReinvite,
    sdp,
    raw,
  };
};

const TRACE_PREFIXES: Array<[string, SipTraceDirection]> = [
  ['sending WebSocket message:', 'sent'],
  ['received WebSocket text message:', 'received'],
  ['received WebSocket binary message:', 'received'],
];

// SIP.js 0.15 `traceSip: true` logs every frame through the log connector
// as "sending WebSocket message:\n\n<SIP>" / "received WebSocket text message:\n\n<SIP>".
export const extractTracedMessage = (
  content: unknown,
): { direction: SipTraceDirection; raw: string } | null => {
  if (typeof content !== 'string') return null;
  for (const [prefix, direction] of TRACE_PREFIXES) {
    if (content.startsWith(prefix)) {
      const raw = content.slice(prefix.length).replace(/^\s+/, '');
      return raw ? { direction, raw: raw.replace(/\n$/, '') } : null;
    }
  }
  return null;
};

const WEBRTC_ONLY_ATTRIBUTES =
  /^a=(fingerprint|setup|ice-ufrag|ice-pwd|ice-options|candidate|end-of-candidates|group:BUNDLE|msid-semantic|mid|extmap|rtcp-fb|ssrc|msid)\b/;

// Rewrites a WebRTC description into the shape of a plain SIP answer:
// RTP/AVP profile, no DTLS, no ICE, no BUNDLE. Used to simulate the answer a
// browser cannot apply.
export const toPlainRtpAvp = (sdp: string): string => {
  const eol = sdp.includes('\r\n') ? '\r\n' : '\n';
  return sdp
    .split(/\r?\n/)
    .filter((line) => !WEBRTC_ONLY_ATTRIBUTES.test(line))
    .map((line) =>
      line.startsWith('m=')
        ? line.replace(/ \S*RTP\/S?AVPF? /, ' RTP/AVP ')
        : line,
    )
    .join(eol);
};
