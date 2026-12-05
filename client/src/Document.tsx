import {ParentProps} from 'solid-js';
import {THEME} from './config/theme';

export default function Document(props: ParentProps) {
  return (
    <html lang="cs">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="title" content="Kde vlak? - Živá mapa vlaků v ČR" />
        <meta name="description" content="Živá mapa osobních vlaků a železničních stanic v České republice. Sledujte aktuální polohu vlaků, zpoždění, trasy a časy příjezdů do stanic. Kliknutím na libovolný vlak na mapě nebo vyhledáním podle čísla vlaku, stanice či dopravce zobrazíte podrobnosti." />

        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://www.kdevlak.cz/" />
        <meta property="og:title" content="Kde vlak? - Živá mapa vlaků v ČR" />
        <meta property="og:description" content="Živá mapa osobních vlaků a železničních stanic v České republice. Sledujte aktuální polohu vlaků, zpoždění, trasy a časy příjezdů do stanic. Kliknutím na libovolný vlak na mapě nebo vyhledáním podle čísla vlaku, stanice či dopravce zobrazíte podrobnosti." />
        <meta property="og:image" content="/assets/banner.png" />

        <meta property="twitter:card" content="summary_large_image" />
        <meta property="twitter:url" content="https://www.kdevlak.cz/" />
        <meta property="twitter:title" content="Kde vlak? - Živá mapa vlaků v ČR" />
        <meta property="twitter:description" content="Živá mapa osobních vlaků a železničních stanic v České republice. Sledujte aktuální polohu vlaků, zpoždění, trasy a časy příjezdů do stanic. Kliknutím na libovolný vlak na mapě nebo vyhledáním podle čísla vlaku, stanice či dopravce zobrazíte podrobnosti." />
        <meta property="twitter:image" content="/assets/banner.png" />

        <meta name="author" content="oxydien" />
        <meta name="author" content="Gemini" />
        <meta name="robots" content="index, follow" />

        <meta name="theme-color" content={THEME.ui.bgPrimary} />
        <link rel="icon" type="image/svg+xml" href="/icon.svg" />

        <title>Kde vlak? - Živá mapa vlaků v ČR</title>
      </head>
      <body style={{ 'background-color': THEME.ui.bgPrimary }}>
        {props.children}
      </body>
    </html>
  );
}
