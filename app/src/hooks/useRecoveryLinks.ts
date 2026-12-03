import { useEffect } from 'react';
import { Linking } from 'react-native';
import { handleRecoveryLink } from '../store/usePasswordRecovery';

export function listenForRecoveryLinks() {
  let mounted = true;
  const subscription = Linking.addEventListener('url', ({ url }) => { void handleRecoveryLink(url); });
  void Linking.getInitialURL().then(url => {
    if (mounted && url) void handleRecoveryLink(url);
  }).catch(() => { /* Warm links can still arrive if launch URL lookup failed. */ });
  return () => {
    mounted = false;
    subscription.remove();
  };
}

export function useRecoveryLinks() {
  useEffect(listenForRecoveryLinks, []);
}
