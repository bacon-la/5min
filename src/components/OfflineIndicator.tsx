import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-center gap-2.5 rounded-xl bg-[#212a34] border border-white/[0.1] px-4 py-2.5 text-xs text-[#c7d0db]"
    >
      <WifiOff className="w-4 h-4 text-[#95c2a0] shrink-0" aria-hidden="true" />
      <span>Offline mode — everything saves directly to this device.</span>
    </div>
  );
};
