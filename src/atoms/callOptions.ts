import { atom, useAtom } from 'jotai';

export interface CustomHeader {
  name: string;
  value: string;
}

export interface ICallOptions {
  destinationNumber: string;
  callerNumber: string;
  callerName: string;
  telnyxCallControlId?: string;
  telnyxSessionId?: string;
  telnyxLegId?: string;
  clientState?: string;
  /** call_control_id of an existing call to link this call to (sent as link_to on the invite). */
  linkTo?: string;
  iceServers?: RTCIceServer[];
  useStereo?: boolean;
  customHeaders?: CustomHeader[];
  debug?: boolean;
  debugOutput?: 'socket' | 'file';
  preferred_codecs?: RTCRtpCodec[];
  prefetchIceCandidates?: boolean;
  trickleIce?: boolean;
  keepConnectionAliveOnSocketClose?: boolean;
}

const callOptionsAtom = atom({
  destinationNumber: '',
  callerName: '',
  callerNumber: '',
  clientState: undefined,
  linkTo: undefined,
  customHeaders: [],
  telnyxCallControlId: undefined,
  telnyxLegId: undefined,
  telnyxSessionId: undefined,
  useStereo: false,
} as ICallOptions);

export const useCallOptions = () => useAtom(callOptionsAtom);
