import { describe, expect, it } from 'vitest';
import {
  extractTracedMessage,
  parseSipMessage,
  summarizeSdp,
  toPlainRtpAvp,
  type ReinviteIndex,
} from './sipTrace';

const webrtcSdp = [
  'v=0',
  'o=- 1 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'm=audio 9 UDP/TLS/RTP/SAVPF 111 0 101',
  'c=IN IP4 0.0.0.0',
  'a=rtpmap:111 opus/48000/2',
  'a=rtpmap:0 PCMU/8000',
  'a=rtpmap:101 telephone-event/8000',
  'a=ice-ufrag:abcd',
  'a=ice-pwd:efghijklmnopqrstuvwxyz12',
  'a=fingerprint:sha-256 AA:BB',
  'a=setup:actpass',
  'a=candidate:1 1 udp 2113937151 192.0.2.1 50000 typ host',
  'a=sendonly',
  'a=rtcp-mux',
  '',
].join('\r\n');

const legacyAnswer = [
  'v=0',
  'o=FreeSWITCH 1 2 IN IP4 198.51.100.1',
  's=FreeSWITCH',
  'c=IN IP4 198.51.100.1',
  't=0 0',
  'm=audio 23050 RTP/AVP 0 101',
  'a=rtpmap:0 PCMU/8000',
  'a=rtpmap:101 telephone-event/8000',
  'a=ptime:20',
  'a=rtcp-mux',
  'a=recvonly',
  '',
].join('\r\n');

const sip = (lines: string[], body = '') =>
  [...lines, `Content-Length: ${body.length}`, '', body].join('\r\n');

describe('summarizeSdp', () => {
  it('accepts a WebRTC offer', () => {
    const s = summarizeSdp(webrtcSdp);
    expect(s.proto).toBe('UDP/TLS/RTP/SAVPF');
    expect(s.codecs).toEqual([
      'opus/48000/2',
      'PCMU/8000',
      'telephone-event/8000',
    ]);
    expect(s.mediaDirection).toBe('sendonly');
    expect(s.setup).toBe('actpass');
    expect(s.candidates).toBe(1);
    expect(s.bundle).toBe(true);
    expect(s.webrtcCompatible).toBe(true);
  });

  it('flags a plain RTP/AVP answer without DTLS or ICE', () => {
    const s = summarizeSdp(legacyAnswer);
    expect(s.proto).toBe('RTP/AVP');
    expect(s.fingerprint).toBe(false);
    expect(s.iceUfrag).toBe(false);
    expect(s.mediaDirection).toBe('recvonly');
    expect(s.webrtcCompatible).toBe(false);
  });
});

describe('parseSipMessage', () => {
  it('labels an in-dialog INVITE, its 200 OK and ACK as a re-INVITE', () => {
    const index: ReinviteIndex = new Map();
    const invite = parseSipMessage(
      sip(
        [
          'INVITE sip:agent@192.0.2.1;transport=ws SIP/2.0',
          'Call-ID: abc',
          'From: <sip:a@sip.telnyx.com>;tag=1',
          'To: <sip:b@sip.telnyx.com>;tag=2',
          'CSeq: 5 INVITE',
          'Content-Type: application/sdp',
        ],
        webrtcSdp,
      ),
      'sent',
      1,
      index,
    );
    expect(invite.method).toBe('INVITE');
    expect(invite.isReinvite).toBe(true);

    // compact headers, as sip.telnyx.com sends them
    const ok = parseSipMessage(
      sip(
        [
          'SIP/2.0 200 OK',
          'i: abc',
          'f: <sip:a@sip.telnyx.com>;tag=1',
          't: <sip:b@sip.telnyx.com>;tag=2',
          'CSeq: 5 INVITE',
          'c: application/sdp',
        ],
        legacyAnswer,
      ),
      'received',
      2,
      index,
    );
    expect(ok.statusCode).toBe(200);
    expect(ok.callId).toBe('abc');
    expect(ok.isReinvite).toBe(true);
    expect(ok.sdp?.webrtcCompatible).toBe(false);

    const ack = parseSipMessage(
      sip([
        'ACK sip:b@198.51.100.1 SIP/2.0',
        'Call-ID: abc',
        'To: <sip:b@sip.telnyx.com>;tag=2',
        'CSeq: 5 ACK',
      ]),
      'sent',
      3,
      index,
    );
    expect(ack.isReinvite).toBe(true);
  });

  it('does not label the initial INVITE and reads the BYE Reason', () => {
    const index: ReinviteIndex = new Map();
    const invite = parseSipMessage(
      sip(
        [
          'INVITE sip:agent@192.0.2.1;transport=ws SIP/2.0',
          'Call-ID: xyz',
          'To: <sip:agent@sip.telnyx.com>',
          'CSeq: 1 INVITE',
          'Content-Type: application/sdp',
        ],
        webrtcSdp,
      ),
      'received',
      1,
      index,
    );
    expect(invite.isReinvite).toBe(false);

    const bye = parseSipMessage(
      sip([
        'BYE sip:b@198.51.100.1 SIP/2.0',
        'Call-ID: xyz',
        'To: <sip:b@sip.telnyx.com>;tag=2',
        'CSeq: 6 BYE',
        'Reason: SIP;cause=488;text="Not Acceptable Here"',
      ]),
      'sent',
      2,
      index,
    );
    expect(bye.reason).toBe('SIP;cause=488;text="Not Acceptable Here"');
    expect(bye.sdp).toBeNull();
  });
});

describe('extractTracedMessage', () => {
  it('reads SIP.js 0.15 traceSip log lines', () => {
    expect(
      extractTracedMessage(
        'sending WebSocket message:\n\nBYE sip:x SIP/2.0\r\n\r\n\n',
      ),
    ).toEqual({ direction: 'sent', raw: 'BYE sip:x SIP/2.0\r\n\r\n' });
    expect(
      extractTracedMessage(
        'received WebSocket text message:\n\nSIP/2.0 200 OK\r\n\r\n\n',
      )?.direction,
    ).toBe('received');
    expect(
      extractTracedMessage(
        'received WebSocket message with CRLF Keep Alive response',
      ),
    ).toBeNull();
    expect(extractTracedMessage({})).toBeNull();
  });
});

describe('toPlainRtpAvp', () => {
  it('turns a WebRTC description into a plain RTP/AVP one', () => {
    const plain = summarizeSdp(toPlainRtpAvp(webrtcSdp));
    expect(plain.proto).toBe('RTP/AVP');
    expect(plain.fingerprint).toBe(false);
    expect(plain.iceUfrag).toBe(false);
    expect(plain.candidates).toBe(0);
    expect(plain.bundle).toBe(false);
    expect(plain.codecs).toEqual(summarizeSdp(webrtcSdp).codecs);
    expect(plain.webrtcCompatible).toBe(false);
  });
});
