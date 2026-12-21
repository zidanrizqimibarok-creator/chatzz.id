import React from 'react';

interface Props {
  isOpen: boolean;
  isIncoming: boolean;
  callerTitle: string;
  callerSubtitle: string;
  callSeconds: number;
  isMuted: boolean;
  isSpeakerOn: boolean;
  remoteAudioRef: React.RefObject<HTMLAudioElement>;
  onAccept: () => void;
  onReject: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
}

export const VoiceCallModal: React.FC<Props> = ({
  isOpen,
  isIncoming,
  callerTitle,
  callerSubtitle,
  callSeconds,
  isMuted,
  isSpeakerOn,
  remoteAudioRef,
  onAccept,
  onReject,
  onEndCall,
  onToggleMute,
  onToggleSpeaker,
}) => {
  if (!isOpen) return null;

  const m = Math.floor(callSeconds / 60)
    .toString()
    .padStart(2, '0');
  const s = (callSeconds % 60).toString().padStart(2, '0');
  const timerStr = `${m}:${s}`;

  return (
    <div className="ios-backdrop">
      <div className="ios-sheet p-6 text-center flex flex-col items-center justify-between h-[430px]">
        <div className="w-full flex justify-between items-center text-xs">
          <span className="font-semibold opacity-65">Audio Lyinqi Chat</span>
          <span className="font-mono font-bold text-sky-500 tabular-nums">{timerStr}</span>
        </div>

        <div className="flex flex-col items-center space-y-3 my-auto">
          <div className="w-24 h-24 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center text-3xl shadow-lg border-2 border-white/50">
            <i className="fa-solid fa-user"></i>
          </div>
          <h3 className="font-bold text-lg">{callerTitle}</h3>
          <p className="text-xs opacity-65 font-mono">{callerSubtitle}</p>
        </div>

        <audio ref={remoteAudioRef} autoPlay />

        <div className="w-full">
          {isIncoming ? (
            <div className="flex gap-3 w-full">
              <button onClick={onReject} className="flex-1 ios-btn-danger">
                Tolak
              </button>
              <button
                onClick={onAccept}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold transition jelly-press shadow-sm"
              >
                Terima
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-around w-full px-4">
              <button
                onClick={onToggleMute}
                className={`w-12 h-12 rounded-full flex items-center justify-center text-sm transition jelly-press ${
                  isMuted
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'jelly-glass'
                }`}
                title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
              >
                <i className={`fa-solid ${isMuted ? 'fa-microphone-slash' : 'fa-microphone'}`}></i>
              </button>
              <button
                onClick={onToggleSpeaker}
                className={`w-12 h-12 rounded-full flex items-center justify-center text-sm transition jelly-press ${
                  isSpeakerOn
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'jelly-glass'
                }`}
                title="Toggle Speaker"
              >
                <i className="fa-solid fa-volume-high"></i>
              </button>
              <button
                onClick={onEndCall}
                className="w-14 h-14 rounded-full bg-rose-500 hover:bg-rose-600 flex items-center justify-center text-white text-lg transition jelly-press shadow-md"
                title="Matikan Telepon"
              >
                <i className="fa-solid fa-phone-slash"></i>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
