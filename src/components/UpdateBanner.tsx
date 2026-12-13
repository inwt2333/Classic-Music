import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { applyWebUpdate, checkForWebUpdate, subscribeToNativeUpdate, type UpdateManifest } from '../platform/update-manager';
import '../styles.css';

export default function UpdateBanner() {
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    let active = true;
    checkForWebUpdate().then((next) => { if (active && next) setManifest(next); }).catch(() => undefined);
    const unsubscribe = subscribeToNativeUpdate((next) => { if (active) setManifest(next); });
    return () => { active = false; if (typeof unsubscribe === 'function') unsubscribe(); };
  }, []);
  if (!manifest || dismissed) return null;
  const update = async () => { setBusy(true); try { await applyWebUpdate(manifest); } finally { setBusy(false); } };
  return <aside className='update-banner' role='status'><div><strong>发现新版本 {manifest.version}</strong><span>{manifest.notes?.[0] || '演出数据与功能已更新，点击即可刷新。'}</span></div><button type='button' onClick={update} disabled={busy}><Download size={15} />{busy ? '更新中…' : '立即更新'}</button><button className='update-dismiss' type='button' aria-label='关闭更新提示' onClick={() => setDismissed(true)}><X size={15} /></button></aside>;
}
