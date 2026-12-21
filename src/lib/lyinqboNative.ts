import { Capacitor, registerPlugin, PluginListenerHandle } from '@capacitor/core';

export interface LyinqboWebViewOpenOptions {
  url: string;
  title?: string;
}

export interface LyinqboWebViewShareEvent {
  url: string;
  title?: string;
}

export interface LyinqboWebViewNavigatedEvent {
  url: string;
  title?: string;
}

export interface LyinqboWebViewClosedEvent {
  lastUrl?: string;
  lastTitle?: string;
}

export interface LyinqboWebViewPlugin {
  open(options: LyinqboWebViewOpenOptions): Promise<{ opened: boolean }>;
  close(): Promise<void>;
  addListener(
    eventName: 'shareUrl',
    listenerFunc: (event: LyinqboWebViewShareEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'navigated',
    listenerFunc: (event: LyinqboWebViewNavigatedEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'closed',
    listenerFunc: (event: LyinqboWebViewClosedEvent) => void
  ): Promise<PluginListenerHandle>;
}

export const LyinqboWebView = registerPlugin<LyinqboWebViewPlugin>('LyinqboWebView');

export function isNativeLyinqboSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}
