# ✦ Garderoba Mea — Studio de Outfit-uri

> **Notă:** Această aplicație este un experiment — am vrut să testez cât de bine reușește AI-ul să îmi transforme ideile într-o aplicație web completă și funcțională. Întregul cod și designul sunt realizate **100% cu AI**.

**Garderoba Mea** este o aplicație web (PWA, funcțională și **offline** pe iPhone/Android/PC) în care îți poți organiza hainele și îți poți crea outfit-uri rapid, cu toate pozele salvate 100% local în browser (`IndexedDB`).

🔗 **Live Demo:** https://puscasudorin.github.io/Aplicatie_Haine/

---

## Funcționalități

- **Garderobă personală**:
  - Încărcare simplă, **încărcare multiplă (Batch Upload)** sau **poză direct cu camera telefonului**.
  - **Eliminare automată a fundalului cu AI** direct în browser (`@imgly/background-removal`).
  - **Crop manual** și **Auto-Crop** automat al marginilor goale.
  - Organizare pe categorii (*Tricouri & Topuri, Pantaloni & Fuste, Rochii, Jachete, Adidași, Pantofi, Accesorii*), sezon, stil (*Casual, Sport, Elegant, Office, Versatil*) și culoare.
  - Căutare, filtrare, favorite și editare rapidă.
- **Studio „Creează Outfit”**:
  - Planșă interactivă (drag & drop, redimensionare, ordine straturi, bară de control mobilă și minimizabilă).
  - **Asistent de Culori & Stil** care evidențiază piesele compatibile (*Se potrivește / Neutru / Nepotrivire*).
  - **Generator Aleatoriu** și **🔥 Mod Swipe** (cu gesturi native de swipe stânga/dreapta pe telefon și memorie pentru combinațiile respinse).
- **Outfit-uri salvate & Export**:
  - Previzualizare clară a fiecărui outfit ca **poză PNG** cu descărcare directă.
  - **💾 Backup (Export / Import `.json`)** pentru a salva sau muta garderoba între dispozitive.
- **PWA Offline (fără internet)**:
  - **iPhone (Safari)**: deschide linkul → apasă **Share** → **Adaugă la ecranul principal**.
  - **Android (Chrome)**: deschide linkul → apasă meniul **⋮** → **Instalează aplicația** (*Install app*) sau **Adaugă la ecranul de pornire**.

---

## Rulare locală

```bash
python3 -m http.server 8000
```
Apoi deschide `http://localhost:8000` în browser.
