import { useState, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import './App.css';

const supabase = createClient(
  'https://dknimqunvpbksgkdomrh.supabase.co',
  'sb_publishable_RSMRpYEl2rUfp3V4HnCQdQ_2SErS2pg'
);

const SFIDE = [
  { id: 1, titolo: 'Fai un brindisi con la festeggiata', punti: 15, richiedeProva: false },
  { id: 2, titolo: 'Foto di gruppo, compresa la festeggiata', punti: 20, richiedeProva: true },
  { id: 3, titolo: 'Fai un selfie con un parente della festeggiata', punti: 20, richiedeProva: true },
  { id: 4, titolo: "Richiama l'attenzione del tuo tavolo per fare un discorso alla festeggiata", punti: 20, richiedeProva: false },
  { id: 5, titolo: 'Fai partire un trenino', punti: 15, richiedeProva: false },
  { id: 6, titolo: 'Fai un selfie con la festeggiata, mentre fate la stessa smorfia', punti: 10, richiedeProva: true },
  { id: 7, titolo: 'Scrivi una dedica alla festeggiata sul quaderno delle dediche', punti: 15, richiedeProva: false },
  { id: 8, titolo: 'Fai partire un applauso per la festeggiata', punti: 15, richiedeProva: false },
  { id: 9, titolo: 'Urla "Auguri Arianna!" al tavolo', punti: 10, richiedeProva: false },
  { id: 10, titolo: 'Fai piangere di gioia la festeggiata', punti: 20, richiedeProva: false },
  { id: 11, titolo: 'Fai una foto con le persone sedute al tuo tavolo', punti: 10, richiedeProva: true },
  { id: 12, titolo: 'Fai un selfie con qualcuno che conosci poco o che hai appena conosciuto alla festa', punti: 15, richiedeProva: true },
  { id: 13, titolo: 'Fai una foto con il tuo bicchiere, calice o bevanda della serata', punti: 10, richiedeProva: true },
  { id: 14, titolo: 'Fai un discorso per la festeggiata', punti: 20, richiedeProva: false },
  { id: 15, titolo: 'Fai una foto in cui si vede bene la torta prima che venga tagliata', punti: 10, richiedeProva: true },
];

export default function App() {
  const [nome, setNome] = useState('');
  const [codice, setCodice] = useState('');
  const [partecipante, setPartecipante] = useState(() => {
    try {
      const salvato = localStorage.getItem('partecipante');
      return salvato ? JSON.parse(salvato) : null;
    } catch {
      return null;
    }
  });
  const [punti, setPunti] = useState(0);
  const [completate, setCompletate] = useState([]);
  const [album, setAlbum] = useState([]);
  const [loading, setLoading] = useState(false);

  // Legge le sfide dell'ospite da Supabase e ricalcola i punti.
  // I punti li prende dall'elenco SFIDE, non dalla colonna points.
  async function caricaPunti(id) {
    const { data, error } = await supabase
      .from('completions')
      .select()
      .eq('guest_id', Number(id));

    console.log('caricaPunti', id, data, error);

    if (error || !data) return;

    setCompletate(data.map((r) => Number(r.challenge_id)));
    setPunti(
      data.reduce((tot, r) => {
        const sfida = SFIDE.find((c) => c.id === Number(r.challenge_id));
        return tot + (sfida ? sfida.punti : 0);
      }, 0)
    );
    setAlbum(data.filter((r) => r.file_url).map((r) => r.file_url));
  }

  // All'apertura, e a ogni ricaricamento della pagina.
  useEffect(() => {
    if (partecipante) caricaPunti(partecipante.id);
  }, [partecipante]);

  // In tempo reale: quando arriva una sfida nuova.
  useEffect(() => {
    if (!partecipante) return;

    const canale = supabase
      .channel('sfide-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'completions' },
        () => {
          caricaPunti(partecipante.id);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canale);
    };
  }, [partecipante]);

  async function login() {
    setLoading(true);

    const { data: festa, error } = await supabase
      .from('parties')
      .select('*')
      .ilike('access_code', codice.trim())
      .limit(1)
      .maybeSingle();

    if (error || !festa) {
      alert('Codice della festa non valido');
      setLoading(false);
      return;
    }

    const { data: esistente } = await supabase
      .from('partecipanti')
      .select()
      .eq('nome', nome.trim())
      .eq('party_id', String(festa.id))
      .maybeSingle();

    let ospite = esistente;

    if (!ospite) {
      const { data: nuovo, error: erroreNuovo } = await supabase
        .from('partecipanti')
        .insert([{ nome: nome.trim(), party_id: String(festa.id) }])
        .select()
        .single();

      if (erroreNuovo) {
        alert(erroreNuovo.message);
        setLoading(false);
        return;
      }
      ospite = nuovo;
    }

    localStorage.setItem('partecipante', JSON.stringify(ospite));
    setPartecipante(ospite);
    setLoading(false);
  }

  function esci() {
    localStorage.removeItem('partecipante');
    setPartecipante(null);
    setPunti(0);
    setCompletate([]);
    setAlbum([]);
    setNome('');
    setCodice('');
  }

  async function completaSfida(sfida, file) {
    setLoading(true);
    let fileUrl = null;

    if (file) {
      const estensione = file.name.split('.').pop();
      const percorso = `${partecipante.party_id}/${partecipante.id}/${crypto.randomUUID()}.${estensione}`;

      const { error: erroreUpload } = await supabase.storage
        .from('birthday-album')
        .upload(percorso, file);

      if (erroreUpload) {
        alert('Errore nel caricamento del file: ' + erroreUpload.message);
        setLoading(false);
        return;
      }

      const { data: url } = supabase.storage
        .from('birthday-album')
        .getPublicUrl(percorso);

      fileUrl = url.publicUrl;
    }

    const { error } = await supabase.from('completions').insert([
      {
        guest_id: partecipante.id,
        challenge_id: sfida.id,
        points: sfida.punti,
        file_url: fileUrl,
      },
    ]);

    if (error) {
      alert('Sfida già completata o errore: ' + error.message);
    } else {
      await caricaPunti(partecipante.id);
      alert('Complimenti! Hai guadagnato ' + sfida.punti + ' punti!');
    }

    setLoading(false);
  }

  if (!partecipante) {
    return (
      <main className="container schermata-ingresso">
        <h1><span className="scintilla">✨</span> The Birthday Game <span className="scintilla">✨</span></h1>
        <p className="sottotitolo">(Fanta diciottesimo)</p>
        <p>Livello 18 sbloccato, ora tocca a te!</p>
        <input
          placeholder="Il tuo nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <input
          placeholder="Codice della festa"
          value={codice}
          onChange={(e) => setCodice(e.target.value)}
        />
        <button onClick={login} disabled={loading || !nome || !codice}>
          {loading ? 'Accesso...' : 'Entra nel gioco'}
        </button>
        <p className="nota-premio">Ps. I primi 3 classificati riceveranno un premio.</p>
      </main>
    );
  }

  return (
    <main className="container">
      <h1><span className="scintilla">✨</span> The Birthday Game <span className="scintilla">✨</span></h1>
      <p className="sottotitolo">(Fanta diciottesimo)</p>
      <h2>Ciao, {partecipante.nome}!</h2>
      <div className="punteggio">⭐ I tuoi punti: {punti}</div>
      <button className="esci" onClick={esci}>Esci</button>

      <h2>Le tue sfide</h2>
      <div className="lista-sfide">
        {SFIDE.map((sfida) => (
          <div className={completate.includes(sfida.id) ? 'sfida completata' : 'sfida'} key={sfida.id}>
            <h3>{sfida.id}. {sfida.titolo}</h3>
            <p className="punti">{sfida.punti} punti</p>

            {completate.includes(sfida.id) ? (
              <p>✅ Completata</p>
            ) : sfida.richiedeProva ? (
              <SfidaConFile sfida={sfida} loading={loading} onCompleta={completaSfida} />
            ) : (
              <button onClick={() => completaSfida(sfida, null)} disabled={loading}>
                Completa sfida
              </button>
            )}
          </div>
        ))}
      </div>

      {album.length > 0 && (
        <>
          <h2>L'album della festa</h2>
          <div className="album">
            {album.map((url, i) => (
              <div key={i} className="ricordo">
                {/\.(mp4|mov|webm|avi)$/i.test(url) ? (
                  <video src={url} controls className="foto-album" />
                ) : (
                  <img src={url} alt="ricordo" className="foto-album" />
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}

function SfidaConFile({ sfida, loading, onCompleta }) {
  const [file, setFile] = useState(null);

  return (
    <>
      <input
        type="file"
        accept="image/*,video/*"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <button onClick={() => onCompleta(sfida, file)} disabled={loading || !file}>
        Completa sfida
      </button>
    </>
  );
}
