import { atomWithMergingStorage } from '@/lib/atomWithMergingStorage';
import { useAtom } from 'jotai';

const sipHost = import.meta.env.VITE_SIP_HOST || 'sip.telnyx.com';

export type SipJsLegacyOptions = {
  username: string;
  password: string;
  domain: string;
  wsServer: string;
  autoAnswer: boolean;
  destination: string;
};

const defaults: SipJsLegacyOptions = {
  username: '',
  password: '',
  domain: sipHost,
  wsServer: `wss://${sipHost}:7443`,
  autoAnswer: true,
  destination: '',
};

export const sipJsLegacyOptionsAtom =
  atomWithMergingStorage<SipJsLegacyOptions>(
    'telnyx_sipjs_legacy_options',
    defaults,
  );

export const useSipJsLegacyOptions = () => useAtom(sipJsLegacyOptionsAtom);
