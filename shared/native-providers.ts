export function isDshProvider(provider: string): boolean {
  return provider === 'deepseek-harness' || provider === 'deepseek-harness-native';
}

export function isCodexProvider(provider: string): boolean {
  return provider === 'codex' || provider.startsWith('codex-');
}

export function hasNativeReplyTime(provider: string): boolean {
  return isCodexProvider(provider) || isDshProvider(provider) || provider === 'opencode';
}
