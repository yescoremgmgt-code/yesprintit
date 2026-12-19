// "Get the app" page — customers download the Android app (APK uploaded in Admin → Settings).
import { useEffect, useState } from 'react';
import { api, isInstalledApp, APP_MODE } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner } from '../components/ui.jsx';
import { fmtDate, fmtSize, waLink } from '../lib/format.js';

const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');
export const isAndroid = () => /Android/i.test(ua());
const isIOS = () => /iPhone|iPad|iPod/i.test(ua()) || (/Macintosh/.test(ua()) && typeof document !== 'undefined' && 'ontouchend' in document);

export default function GetApp() {
  const { config } = useStore();
  const [app, setApp] = useState(null);
  useEffect(() => {
    api('/api/app').then(setApp).catch(() => setApp({ available: false }));
  }, []);
  const b = config?.business || {};
  const pageUrl = `${window.location.origin}/app`;
  const inApp = isInstalledApp() || APP_MODE !== 'web';
  const device = isAndroid() ? 'android' : isIOS() ? 'ios' : 'desktop';

  return (
    <div className="getapp">
      <section className="getapp-hero">
        <div className="container getapp-hero-in">
          <img src="/icons/icon-192.png" alt="" className="getapp-icon" />
          <div className="getapp-head">
            <span className="eyebrow">Android app</span>
            <h1>{b.name || 'YES Print'} app</h1>
            <p>Order file covers, visiting cards and more in a few taps. Track your orders, approve proofs and pay — all from your phone.</p>
            {!app ? <Spinner /> : inApp ? (
              <div className="ok-box"><Icon name="check" size={16} stroke={3} /> You are already using the app.</div>
            ) : !app.available ? (
              <div className="info-box">The app is coming soon. Meanwhile this website works the same on your phone.</div>
            ) : device === 'ios' ? (
              <div className="info-box">
                The app is for Android phones. On iPhone, add the shop to your Home Screen: open this website in <b>Safari</b> → tap <b>Share</b> <Icon name="upload" size={14} /> → <b>Add to Home Screen</b>.
              </div>
            ) : (
              <div className="getapp-cta">
                <a className="btn btn-primary btn-lg" href={app.url} download>
                  <Icon name="download" size={20} /> Download for Android
                </a>
                <span className="small muted">{fmtSize(app.size)}{app.version ? ` · version ${app.version}` : ''}{app.updated_at ? ` · updated ${fmtDate(app.updated_at)}` : ''}</span>
                {device === 'desktop' && (
                  <div className="getapp-desk">
                    <p className="small" style={{ margin: 0 }}>On a computer? Open this page on your Android phone:</p>
                    <code className="code-inline">{pageUrl}</code>
                    <a className="btn btn-wa btn-sm" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Install the ${b.name || 'YES Print'} app: ${pageUrl}`)}`}>
                      <Icon name="chat" size={15} /> Send the link to my phone on WhatsApp
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="container getapp-body">
        <div className="getapp-grid">
          <div className="card card-pad">
            <h3>How to install</h3>
            <ol className="getapp-steps">
              <li><b>Tap “Download for Android”</b> and wait for the download to finish.</li>
              <li><b>Open the downloaded file</b> — tap the notification, or open <i>Files → Downloads</i>.</li>
              <li>If your phone asks, allow <b>“Install unknown apps”</b> for Chrome (or your browser), then go back and tap <b>Install</b>.</li>
              <li>If Google Play Protect shows a warning, tap <b>More details → Install anyway</b>. It appears because the app is installed from our website instead of the Play Store.</li>
              <li>Open <b>{b.name || 'YES Print'}</b> from your home screen and log in.</li>
            </ol>
          </div>
          <div className="card card-pad">
            <h3>Why use the app</h3>
            <ul className="getapp-why">
              <li><Icon name="check" size={16} stroke={3} /> Opens straight to your orders and saved addresses</li>
              <li><Icon name="check" size={16} stroke={3} /> Approve proofs and pay in seconds</li>
              <li><Icon name="check" size={16} stroke={3} /> Always shows the latest designs and prices — no need to reinstall for updates</li>
              <li><Icon name="check" size={16} stroke={3} /> Download only from this page — it is our official app</li>
            </ul>
            {app?.notes && (
              <>
                <h4 style={{ marginBottom: 4 }}>What’s new</h4>
                <p className="small" style={{ whiteSpace: 'pre-line', marginTop: 0 }}>{app.notes}</p>
              </>
            )}
            <a className="small" href={waLink(b.whatsapp, 'Hi, I need help installing the YES Print app.')} target="_blank" rel="noreferrer">Need help installing? Chat with us on WhatsApp →</a>
          </div>
        </div>
      </div>
    </div>
  );
}
