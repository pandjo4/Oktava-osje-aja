# EMOCIJE — kartaška igra

## Pokretanje lokalno
1. Instaliraj Node.js 18 ili noviji.
2. U folderu projekta pokreni `npm install`.
3. Pokreni `npm start`.
4. Otvori `http://localhost:3000`.

## GitHub + Render
1. Napravi GitHub repository i u njega postavi sadržaj ZIP-a.
2. Na Renderu izaberi **New > Web Service** i poveži repository.
3. Render prepoznaje `render.yaml`; ako ručno podešavaš:
   - Build Command: `npm install`
   - Start Command: `npm start`
4. Nakon deploya otvori Render URL. Igra koristi Socket.IO za multiplayer.

## Pravila u ovoj verziji
- 2–6 igrača, 7 početnih karata po igraču.
- U potezu vučeš jednu kartu, pa možeš odbaciti jedan set od najmanje 3 iste emocije.
- Ravnodušnost je džoker: može zamijeniti nedostajuće karte u setu, ali se ne koristi za završni skup svih 8 emocija.
- Pobjeda: ostaneš bez karata ili skupiš svih 8 različitih emocija bez Ravnodušnosti.
- Dvostruko izvlačenje iste emocije u jednom potezu daje Bijes.
- Prvi na rang-listi dobija Sreću na početku svog poteza, posljednji Tugu.
- Nakon 6. kruga svi dobijaju Iščekivanje na početku poteza.
- Odbacivanje 6+ karata odjednom daje ostalima Iznenađenje.
- Uspješan dogovor daje Povjerenje oboma; prevara daje Gađenje prevarenom i Strah prevarantu.
- Solo igra i multiplayer koriste isti server; botovi imaju 3 nivoa težine.
