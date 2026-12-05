import { ArrowLeft } from '@lucide/solid';
import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { httpStatus } from '@solidjs/web';
import { THEME } from '../config/theme';
import { t } from '../i18n';
import { paths } from '../router';

export const route = {
  preload: () => httpStatus(404),
} satisfies RouteDefinition;

export default function NotFound() {
  return (
    <main
      class="flex h-dvh w-full flex-col items-center justify-center px-6 text-center"
      style={{
        'background-color': THEME.ui.bgPrimary,
        color: THEME.ui.textPrimary,
      }}
    >
      <Title>404 — {t('notFoundTitle')}</Title>
      <div
        class="max-w-md rounded-2xl border p-8 shadow-2xl"
        style={{
          'background-color': THEME.ui.bgSurface,
          'border-color': THEME.ui.border,
        }}
      >
        <div
          class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl"
          style={{ 'background-color': THEME.ui.bgElevated }}
        >
          <img src="/icon.svg" alt="" class="h-7 w-7" />
        </div>
        <div
          class="font-mono text-xs font-semibold tracking-widest uppercase"
          style={{ color: THEME.ui.accent }}
        >
          404
        </div>
        <h1 class="mt-1 text-2xl font-bold" style={{ color: THEME.ui.textPrimary }}>
          {t('notFoundTitle')}
        </h1>
        <p class="mt-2 text-sm" style={{ color: THEME.ui.textSecondary }}>
          {t('notFoundDesc')}
        </p>

        <div class="mt-6 flex items-center justify-center gap-3">
          <a
            href={paths()}
            class="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition hover:opacity-90"
            style={{
              'background-color': `${THEME.ui.accent}33`,
              color: THEME.ui.accent,
            }}
          >
            <ArrowLeft size={16} />
            <span>{t('backHome')}</span>
          </a>
        </div>
      </div>
    </main>
  );
}
