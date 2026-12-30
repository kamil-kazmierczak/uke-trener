# UKE Trener — Kategoria 1

Nieoficjalny trener do egzaminu UKE uprawniającego do ubiegania się o pozwolenie radiowe kategorii 1 w służbie radiokomunikacyjnej amatorskiej. Aplikacja działa lokalnie, bez zależności npm: Node.js serwuje interfejs i zapisuje postęp nauki na dysku.

![Pulpit aplikacji UKE Trener](docs/screenshot_dashboard.png)

## Funkcje

- Oficjalna baza **521 pytań** w 4 przedmiotach, z rysunkami z materiałów UKE
- Codzienna sesja z powtórkami rozłożonymi w czasie (spaced repetition)
- Próbny egzamin UKE: 4 przedmioty × 8 pytań, próg 6/8 w każdym przedmiocie
- Nauka tematami, przeglądanie bazy, oznaczanie trudnych pytań i własne notatki
- Pulpit gotowości, seria dni nauki i odznaki
- Eksport i import postępu w pliku JSON

## Uruchomienie

Wymagany jest Node.js 22 (obraz Dockera używa `node:22-alpine`). Aplikacja nie instaluje pakietów npm.

### Docker Compose

```bash
docker compose up --build
```

Kontener nasłuchuje na porcie **3000**. Compose publikuje go tylko lokalnie: [http://127.0.0.1:8081](http://127.0.0.1:8081). Postęp trafia do wolumenu `uke-data` jako `/data/progress.json`.

### Zwykły Node.js

```bash
npm start
```

albo `node server.js`. Serwer nasłuchuje na `0.0.0.0` i porcie **3000** (zmienna `PORT`). Adres w przeglądarce: [http://localhost:3000](http://localhost:3000). Postęp jest w `data/progress.json` (katalog można zmienić zmienną `DATA_DIR`).

## Testy

```bash
npm test
```

## Skróty klawiszowe

| Skrót | Działanie |
| --- | --- |
| `1` `2` `3` | Wybór odpowiedzi |
| `Enter` | Następne pytanie / zatwierdzenie |
| `F` | Oznacz lub odznacz pytanie jako trudne |
| `N` | Otwórz lub zapisz notatkę |
| `←` `→` | Poprzednie / następne pytanie w egzaminie |
| `G`, potem `1`–`6` | Przejście między zakładkami |
| `?` | Pokaż lub ukryj listę skrótów |
| `Esc` | Zamknij okno lub pole notatki |

## Postęp i kopia zapasowa

Postęp (powtórki, egzaminy, flagi, notatki, data egzaminu) jest w jednym pliku JSON:

- Node.js: `data/progress.json`
- Docker: `/data/progress.json` w wolumenie `uke-data`

Pliki postępu są w `.gitignore` i nie powinny trafiać do repozytorium.

Kopię zapasową pobierzesz w zakładce **Kopia zapasowa** (`G`, potem `6`) albo pod adresem `/api/export`. Ten sam plik można później wczytać z powrotem. Warto też skopiować sam `progress.json`. Aplikacja nie robi automatycznych kopii.

## Bezpieczeństwo

Aplikacja jest **jednoosobowa i nie ma uwierzytelniania**. Każdy, kto ma dostęp do serwera, może odczytać i zmienić zapisany postęp. **Nie wystawiaj jej do publicznego internetu.** Compose wiąże port tylko z `127.0.0.1`; przy zwykłym Node serwer nasłuchuje na wszystkich interfejsach, więc uruchamiaj go wyłącznie w zaufanej sieci lokalnej.

## Źródło pytań i zastrzeżenia

Pytania, rysunki i klucz odpowiedzi pochodzą z materiałów Urzędu Komunikacji Elektronicznej:

[https://bip.uke.gov.pl/egzaminy-tresc/egzaminy-w-sluzbie-radiokomunikacyjnej-amatorskiej,1.html](https://bip.uke.gov.pl/egzaminy-tresc/egzaminy-w-sluzbie-radiokomunikacyjnej-amatorskiej,1.html)

Pobrano 30 grudnia 2026.

Projekt jest **nieoficjalny** i **nie jest powiązany z UKE**. Wyjaśnienia do pytań oraz podział na tematy zostały wygenerowane z pomocą AI i mogą zawierać błędy. Przy nauce rozstrzygające są oficjalne materiały UKE.
