import { Link, Title } from '@solidjs/meta';
import { Loading } from 'solid-js';
import { THEME, THEME_CSS_VARS } from './config/theme';
import { t } from './i18n';
import { Router } from './router';
import './App.css';

export default function App() {
  return <>
    <Router>
      {(props) => (
        <div class="contents" style={THEME_CSS_VARS}>
          <Title>{t('pageTitle')}</Title>
          <Link rel="icon" type="image/svg+xml" href="/icon.svg" />
          <Loading
            fallback={
              <main
                class="flex h-screen w-screen items-center justify-center"
                style={{
                  'background-color': THEME.ui.bgPrimary,
                  color: THEME.ui.textSecondary,
                }}
              >
                Loading…
              </main>
            }
          >
            {props.children}
          </Loading>
        </div>
      )}
    </Router>
  </>;
}
