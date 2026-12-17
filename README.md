# Telnyx JS Voice SDK Demo Application

[![NPM Version](https://img.shields.io/npm/v/@telnyx/webrtc.svg)](https://www.npmjs.com/package/@telnyx/webrtc)
[![License](https://img.shields.io/github/license/team-telnyx/webrtc-demo-js.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-blue.svg)](https://reactjs.org/)

An open source reference implementation of Telnyx's Voice SDK for web browsers. This project demonstrates how to use the Telnyx JS Voice SDK to make and receive calls in a web browser. 📞 🔥

## Project Structure

- **React/TypeScript Application**: A modern web application built with React and TypeScript
- **Telnyx WebRTC SDK Integration**: Demonstrates how to integrate and use the Telnyx WebRTC SDK
- **Complete Dialer Interface**: Includes a full-featured dialer with call history, audio visualization, and more

## Project Setup

1. Clone the repository

   ```bash
   git clone https://github.com/team-telnyx/webrtc-demo-js.git
   cd webrtc-demo-js
   ```

2. Install dependencies

   ```bash
   yarn install
   ```

3. Start the development server

   ```bash
   yarn dev
   ```

4. Open your browser and navigate to `http://localhost:5173`

5. Enjoy! 😎

## SIP Credentials

In order to start making and receiving calls using the Telnyx WebRTC SDK, you will need to get SIP Credentials:

1. Access [Telnyx Portal](https://portal.telnyx.com/)
2. Sign up for a Telnyx Account
3. Create a Credential Connection to configure how you connect your calls
4. Create an Outbound Voice Profile to configure your outbound call settings and assign it to your Credential Connection

For more information on how to generate SIP credentials, check the [Telnyx WebRTC quickstart guide](https://developers.telnyx.com/docs/v2/webrtc/quickstart).

## Features

- **Make and Receive Calls**: Place outbound calls and receive incoming calls
- **Call Controls**: Mute, hold, and end calls
- **DTMF Support**: Send DTMF tones during active calls
- **Call History**: View your recent calls
- **Audio Visualization**: Visual representation of audio input/output
- **Custom Headers**: Add custom SIP headers to your calls
- **Codec Selection**: Choose preferred audio codecs
- **Registration Timing**: The header shows how long the SDK took from `new TelnyxRTC()` to `telnyx.ready`, with the per-step breakdown recorded by @telnyx/webrtc 2.28.0+
- Region pinning with every region the installed SDK documents (`asia`, `in`, `me` since 2.28.x; `south-asia` listed as deprecated) and region-aware default ICE servers; `staging` selects the staging signaling edge (`staging.rtc.telnyx.com`, allowlisted accounts only) with the flat TURN names
- Keep Connection Warm: drives `TelnyxRTC.keepConnectionWarm()` while the demo is not connected, so the first connect skips DNS, TCP and TLS

## SIP.js 0.15 re-INVITE tab

The **SIP.js 0.15 re-INVITE** tab runs plain [SIP.js 0.15.10](https://www.npmjs.com/package/sip.js/v/0.15.10) (legacy `UA`/`Session` API, installed as `sip.js-legacy`) against `wss://sip.telnyx.com:7443` with a SIP credential, without the Telnyx SDK. Use it to check how a browser on that stack handles re-INVITEs:

- **Hold / Unhold / Plain re-INVITE** send re-INVITEs from the browser (`session.hold()` offers `a=sendonly`).
- Re-INVITEs sent by Telnyx (for example when Call Control moves the call between conferences) are answered automatically.
- The SIP trace labels every re-INVITE with its 200 OK and ACK, and summarises each SDP: profile, direction, DTLS, ICE and BUNDLE. Rows turn red when an SDP is one the browser cannot apply or a message carries a `Reason` header.
- If SIP.js 0.15 cannot apply the SDP in a 200 OK to its own re-INVITE, it ACKs and immediately sends `BYE` with `Reason: SIP;cause=488;text="Not Acceptable Here"`. If it cannot apply an offer in a re-INVITE from Telnyx, it answers `488`.
- **Hold, simulate plain RTP/AVP answer** puts the call on hold and rewrites the 200 OK answer in the browser, just before SIP.js applies it, into a plain SIP answer: `RTP/AVP`, no DTLS, no ICE, no BUNDLE. This reproduces the browser rejecting the answer and SIP.js 0.15 sending `BYE` with cause 488 right after the ACK. The SIP trace still shows the original 200 OK; the events panel shows the rewrite and the browser error.
- **Download JSON** exports the trace and events.

In development mode the domain defaults to `sipdev.telnyx.com`. Set the domain to `sip.telnyx.com` and the WebSocket server to `wss://sip.telnyx.com:7443` for production credentials.

## Documentation

For more detailed information, check out these resources:

- [Telnyx WebRTC Product Page](https://telnyx.com/products/webrtc)
- [JS SDK Anatomy](https://developers.telnyx.com/docs/voice/webrtc/js-sdk/anatomy)
- [JS SDK Changelog](https://developers.telnyx.com/docs/voice/webrtc/js-sdk/changelog)
- [Quick Start Guide](https://developers.telnyx.com/docs/voice/webrtc/js-sdk/demo-app)
- [API Reference](https://developers.telnyx.com/docs/api/v2/webrtc)

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

[MIT License](LICENSE) © [Telnyx](https://github.com/team-telnyx)
