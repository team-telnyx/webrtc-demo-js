import BlackBoxTestLog from './components/BlackBoxTestLog';
import CallHistory from './components/CallHistory';
import CallNotificationHandler from './components/CallNotificationHandler';
import CallOptions from './components/CallOptions';
import ClientAutoConnect from './components/ClientAutoConnect';
import ConnectionWarmer from './components/ConnectionWarmer';
import ClientOptions from './components/ClientOptions';
import Dialer from './components/Dialer';
import PageLayout from './components/PageLayout';
import { Toaster } from './components/ui/sonner';
import { TooltipProvider } from './components/ui/tooltip';
import WebSocketMessageLog from './components/WebSocketMessageLog';
import { ThemeProvider } from './providers/ThemeProvider';
import ClientModeTabs from './components/ClientModeTabs';
import { useClientMode } from './atoms/clientMode';
import SimpleUserClientOptions from './components/SimpleUserClientOptions';
import SimpleUserDialer from './components/SimpleUserDialer';
import SimpleUserCallOptions from './components/SimpleUserCallOptions';
import SipJsCallNotificationHandler from './components/SipJsCallNotificationHandler';
import { SipJsCall } from './components/SipJsCall';
import AiAgentView from './components/AiAgentView';
import MediaRecoveryDialog from './components/MediaRecoveryDialog';
import SipJsLegacyView from './components/SipJsLegacyView';
import PreCallDiagnosticsPage from './components/PreCallDiagnosticsPage';
import StreamingAudioPanel from './components/StreamingAudioPanel';
import StreamingAudioHandler from './components/StreamingAudioHandler';
import { cn } from './lib/utils';

const SdkDemoView = () => (
  <div className="md:grid md:grid-cols-3 gap-4 flex flex-col">
    <ClientOptions />
    <Dialer />
    <CallOptions />

    <div className="col-span-2">
      <WebSocketMessageLog />
    </div>
    <CallHistory />

    <div className="col-span-2">
      <BlackBoxTestLog />
    </div>
    <StreamingAudioPanel />
  </div>
);

const SipJsDemoView = () => (
  <div className="grid md:grid-cols-2 gap-4">
    <SimpleUserClientOptions />
    <SimpleUserDialer />
    <SimpleUserCallOptions />
  </div>
);

const App = () => {
  const [mode] = useClientMode();

  return (
    <ThemeProvider defaultTheme="dark">
      <TooltipProvider>
        <PageLayout fitViewport={mode === 'aiagent'}>
          <div
            className={cn(
              'p-4 space-y-4',
              mode === 'aiagent' &&
                'md:h-full md:grid md:grid-rows-[auto_minmax(0,1fr)] md:space-y-0 md:gap-4',
            )}
          >
            <ClientModeTabs />
            {mode === 'sipjs' && <SipJsDemoView />}
            {mode === 'sipjs015' && <SipJsLegacyView />}
            {mode === 'aiagent' && <AiAgentView />}
            {mode === 'sdk' && <SdkDemoView />}
            {mode === 'precall' && <PreCallDiagnosticsPage />}
          </div>
        </PageLayout>

        {mode === 'sdk' && (
          <>
            <ClientAutoConnect />
            <ConnectionWarmer />
            <CallNotificationHandler />
            <StreamingAudioHandler />
            <MediaRecoveryDialog />
          </>
        )}
        {mode === 'sipjs' && <SipJsCallNotificationHandler />}
        {mode === 'sipjs' && <SipJsCall />}
      </TooltipProvider>
      <Toaster />
    </ThemeProvider>
  );
};

export default App;
