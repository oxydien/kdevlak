import { ExternalLink, Mail, X } from '@lucide/solid';
import { Show, onSettled } from 'solid-js';
import { THEME } from '../config/theme';
import { t } from '../i18n';

export interface IntroModalProps {
  open: boolean;
  onClose: () => void;
}

export function IntroModal(props: IntroModalProps) {
  onSettled(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && props.open) {
        props.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        onClick={() => props.onClose()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="intro-modal-title"
      >
        <div
          class="relative w-full max-w-md rounded-2xl border p-6 shadow-2xl"
          style={{
            'background-color': THEME.ui.bgSurface,
            'border-color': THEME.ui.border,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => props.onClose()}
            aria-label={t('close')}
            class="theme-hover-text theme-hover-surface absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg transition"
            style={{ color: THEME.ui.textSecondary }}
          >
            <X size={16} />
          </button>

          <div class="flex items-center gap-3">
            <div
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ 'background-color': THEME.ui.bgElevated }}
            >
              <img src="/icon.svg" alt="" class="h-7 w-7" />
            </div>
            <h2
              id="intro-modal-title"
              class="text-lg font-bold"
              style={{ color: THEME.ui.textPrimary }}
            >
              {t('introTitle')}
            </h2>
          </div>

          <p
            class="mt-4 text-sm leading-relaxed"
            style={{ color: THEME.ui.textPrimary }}
          >
            {t('introDescription')}
          </p>
          <p
            class="mt-2.5 text-sm leading-relaxed"
            style={{ color: THEME.ui.textSecondary }}
          >
            {t('introFeatures')}
          </p>

          <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <a
              href="https://github.com/oxydien/kdevlak"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1.5 text-xs font-medium transition hover:underline"
              style={{ color: THEME.ui.accent }}
            >
              <span>{t('introSourceCode')}</span>
              <ExternalLink size={12} />
            </a>
            <a
              href="mailto:business@oxydien.dev"
              class="inline-flex items-center gap-1.5 text-xs font-medium transition hover:underline"
              style={{ color: THEME.ui.accentSoft }}
            >
              <Mail size={12} />
              <span>{t('introContact')}: business@oxydien.dev</span>
            </a>
          </div>

          <p
            class="mt-4 border-t pt-3 text-[11px] leading-relaxed"
            style={{
              'border-color': THEME.ui.border,
              color: THEME.ui.textMuted,
            }}
          >
            {t('introLegal')}
          </p>

          <div class="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => props.onClose()}
              class="rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-90"
              style={{
                'background-color': `${THEME.ui.accent}33`,
                color: THEME.ui.accent,
              }}
            >
              {t('introDismiss')}
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}
