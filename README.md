# Secret santa

Familjens svenska Secret Santa: lösenord, namnval med bekräftelse, gyllene skrapbiljett och ett litet tomtespel. Byggd för GitHub Pages utan server eller externa JavaScript-beroenden.

Deltagare: Oscar, Heidi, Olof, Arnaud, Magnus, Katja och Cajsa. Julklappsbudget: cirka 400 kr. Julklapparna byts på julafton, den 24 december 2026. Tid och plats är ännu inte bestämda. Inga parningsundantag är konfigurerade.

Oscar ger till Magnus enligt en fast parning. Övriga mottagare lottas med samma regler om en givare och en mottagare per person och inga självparningar.

## Starta lokalt

Kräver Node.js 22 eller senare. Ingen installation av paket behövs.

```powershell
npm run dev
```

Öppna adressen som skrivs ut i terminalen. Den redan sparade lottningen används. Det lokala lösenordet finns i din ignorerade `.env.local`.

```powershell
npm test
npm run build
```

## Lottningen och Oscars överraskning

`data/event.json` innehåller en sparad, krypterad lottning. Varje deltagare ger till exakt en annan person och får av exakt en person. Inga parningar skrivs ut i terminalen eller visas för organisatören. Oscar öppnar sin egen biljett på samma sätt som resten av familjen.

Alla enheter använder samma fil. Att ladda om sidan, byta enhet, starta om servern eller publicera igen lottar **inte** om. Behåll och versionshantera `data/event.json`. Lottningen sparas inte enbart i webbläsaren.

## Fyll i familjens uppgifter

Ändra `family.config.json`:

- `budget`: nu `400`. Sätt `budgetApproximate` till `true` för att visa beloppet som ungefärligt.
- `exchangeDate`: exempelvis `"2026-12-24"`, eller `null`.
- `exchangeTime` och `location`: text eller `null`.
- `exclusions`: exempelvis `[["oscar", "heidi"]]` hindrar båda från att dra varandra. Lägg bara in faktiska regler som familjen har valt.
- `fixedAssignments`: riktade fasta parningar. `[["oscar", "magnus"]]` betyder att Oscar ger till Magnus. En mottagare kan bara ha en givare.

Med samma lösenord i `.env.local`, kör:

```powershell
npm run draw
npm run build
```

Befintliga parningar bevaras när du ändrar datum, budget eller namnens visningstext. Bygget stoppar om konfigurationen och den krypterade filen inte stämmer överens.

Om deltagar-id, undantag eller fasta parningar ändras krävs ett uttryckligt beslut att lotta om:

```powershell
npm run draw -- --redraw
```

Det byter hela lottningen och återställer biljettstatusen. Gör det före familjens första avslöjande. Ingen behöver känna till resultatet.

## Välj eller byt familjens lösenord

`.env.local` är ignorerad av Git och ska aldrig publiceras. `.env.example` visar formatet. Välj ett nytt, gärna längre, gemensamt lösenord innan ni delar sidan.

För att byta från det nuvarande lösenordet utan att lotta om, skriv tillfälligt båda i `.env.local`:

```dotenv
SECRET_SANTA_PASSWORD=det-nya-losenordet
PREVIOUS_SECRET_SANTA_PASSWORD=det-nuvarande-losenordet
```

Kör `npm run draw` och ta sedan bort `PREVIOUS_SECRET_SANTA_PASSWORD`. Bygg och publicera igen. Inga parningar ändras.

Sidan använder PBKDF2 och AES-GCM för den publicerade familjeinformationen och de enskilda biljetterna. Det är ett gemensamt lösenordsskydd för en familj som litar på varandra, inte separata användarkonton. Alla som känner lösenordet kan välja vilket namn som helst. En kort eller lättgissad lösenfras kan angripas offline. Källkodens konfigurationsfil innehåller familjens namn om själva GitHub-repot är offentligt.

## Publicera med GitHub Pages

1. Lägg projektet i ditt GitHub-repo och pusha till `main` eller `master`.
2. Öppna repots **Settings → Pages → Build and deployment → Source** och välj **GitHub Actions**.
3. Workflow-filen `.github/workflows/pages.yml` kör testerna, bygger `dist/` och publicerar sidan. Den kan också startas manuellt under **Actions**.

Lösenord behövs inte i GitHub Actions eftersom den krypterade filen redan är genererad. Alla webbplatslänkar är relativa så att sidan fungerar även under ett repo-namn. Bara de publika webbplatsfilerna kopieras till `dist/`; varken `.env.local` eller `family.config.json` följer med.

Arbetsflödet följer [GitHubs dokumentation för egna Pages-arbetsflöden](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Små detaljer

- Senast valda person minns den här enheten. Varje gång du öppnar biljetten får den ett nytt guldlager att skrapa, även om du öppnat den tidigare. **Skrapa biljetten igen** låter dig göra om avslöjandet med samma mottagare. Lösenordsåtkomst gäller den aktuella fliken. **Byt person** finns för delade enheter, och låssymbolen låser sidan.
- Skrapa med mus eller finger. Knappen **Visa utan att skrapa** och Enter/mellanslag på biljetten ger ett tillgängligt alternativ.
- Spelet tar 30 sekunder. Mus, finger, piltangenter och knappar stöds. Pepparkakor ger 10 poäng, kol drar av 15. Rekord sparas per person på enheten. Spelet pausas om fliken tappar fokus.
- Julspelets topplista visar varje familjemedlems bästa avslutade omgång på den här enheten. Välj ditt namn innan du spelar för att registrera poängen. Delade placeringar stöds, och ett lägre resultat skriver aldrig över rekordet. Listan synkroniseras mellan flikar, men inte mellan enheter; en gemensam lista på olika mobiler behöver en separat databas.
- Snö faller över hela sidan, och snödrivan längst ned virvlar upp och formas om när du sveper med pekaren eller fingret. Lagret fångar inga klick. Vid minskad rörelse visas stilla snö.
- Popupfönster animeras in och ut. Guldbiljetten har skimrande folie, guldkorn under skrapningen, en förloppsindikator och ett animerat avslöjande.
- Dekorativa animationer följer enhetens inställning för minskad rörelse.
- Google Fonts används när nätet är tillgängligt; lokala systemtypsnitt fungerar som reserv.
- Familjens julkollage används som gemensam bakgrund efter inloggning, med lätt genomskinliga ytor i varm gräddvit och salviagrön. Inloggningssidan har en ljus bakgrund utan bild. Bilden finns i `assets/julkollage.jpg` och följer med i bygget.
- Knappen **Visa bakgrunden** döljer sidinnehållet så att kollaget syns. **Visa sidan** eller Escape tar dig tillbaka till samma plats och biljett. Ett pågående spel pausas medan du tittar på bilderna.
- Efter rätt lösenord visas kollaget och en välkomsttext i fem sekunder, följt av instruktionen att välja namn i fem sekunder. Därefter öppnas namnvalet. Inga knappar eller paneler visas under introduktionen. Om sidan laddas om mitt i introduktionen fortsätter den från samma tidpunkt.
