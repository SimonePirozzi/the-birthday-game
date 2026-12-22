import { useState, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import './App.css';

const supabase = createClient(
  'https://dknimqunvpbksgkdomrh.supabase.co',
  'sb_publishable_RSMRpYEl2rUfp3V4HnCQdQ_2SErS2pg'
);

const CHALLENGES = [
  { id: 1, title: 'Fai un brindisi con la festeggiata', points: 15, requiresProof: false },
  { id: 2, title: 'Foto di gruppo, compresa la festeggiata', points: 20, requiresProof: true },
  { id: 3, title: 'Fai un selfie con un parente della festeggiata', points: 20, requiresProof: true },
  { id: 4, title: "Richiama l'attenzione del tuo tavolo per fare un discorso alla festeggiata", points: 20, requiresProof: false },
  { id: 5, title: 'Fai partire un trenino', points: 15, requiresProof: false },
  { id: 6, title: 'Fai un selfie con la festeggiata, mentre fate la stessa smorfia', points: 10, requiresProof: true },
  { id: 7, title: 'Scrivi una dedica alla festeggiata sul quaderno delle dediche', points: 15, requiresProof: false },
  { id: 8, title: 'Fai partire un applauso per la festeggiata', points: 15, requiresProof: false },
  { id: 9, title: 'Urla "Auguri Arianna!" al tavolo', points: 10, requiresProof: false },
  { id: 10, title: 'Fai piangere di gioia la festeggiata', points: 20, requiresProof: false },
  { id: 11, title: 'Fai una foto con le persone sedute al tuo tavolo', points: 10, requiresProof: true },
  { id: 12, title: 'Fai un selfie con qualcuno che conosci poco o che hai appena conosciuto alla festa', points: 15, requiresProof: true },
  { id: 13, title: 'Fai una foto con il tuo bicchiere, calice o bevanda della serata', points: 10, requiresProof: true },
  { id: 14, title: 'Fai un discorso per la festeggiata', points: 20, requiresProof: false },
  { id: 15, title: 'Fai una foto in cui si vede bene la torta prima che venga tagliata', points: 10, requiresProof: true },
];


export default function App() {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [participant, setParticipant] = useState(() => {
  try {
    const salvato = localStorage.getItem('partecipante');
    return salvato ? JSON.parse(salvato) : null;
  } catch {
    return null;
  }
});
  const [completed, setCompleted] = useState<number[]>([]);
  const [points, setPoints] = useState(0);
  const [album, setAlbum] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!participant) return;
    console.log('PROVA', participant);
    console.log('effect punti, partecipante:', participant);
        supabase
      .from('completions')
      .select()
      .eq('guest_id', String(participant.id))
      .then(({ data }) => {
        if (!data) return;
        const fatti = data.map((r) => Number(r.challenge_id));
        setCompleted(fatti);
        setPoints(
          data.reduce((tot, r) => {
            const sfida = CHALLENGES.find((c) => c.id === Number(r.challenge_id));
            return tot + (sfida ? sfida.points : 0);
          }, 0)
        );
      });
        loadProgress(participant.id);

    const canale = supabase
      .channel('sfide-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'completions' },
        (payload) => {
          if (payload.new.guest_id === participant.id) {
            loadProgress(participant.id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canale);
    };
  }, [participant]);

  async function login() {
    setLoading(true);

    const { data: party, error: partyError } = await supabase
      .from('parties')
      .select('*')
      .eq('access_code', code.trim())
      .eq('is_open', true)
      .maybeSingle();

    console.log('Codice inserito:', code.trim());
    console.log('Risultato Supabase:', party);
    console.log('Errore Supabase:', partyError);
    if (!party) {
      alert('Codice festa non valido.');
      setLoading(false);
      return;
    }

    const { data: guest, error } = await supabase
    .from('partecipanti')
    .insert([{ nome: name, party_id: String(party.id) }])
    .select()
    .single();
  
  if (error) {
    console.error('Errore registrazione partecipante:', error);
    alert(error.message);
  } else {
    setParticipant(guest);
    localStorage.setItem('partecipante', JSON.stringify(guest));
    await loadProgress(guest.id);
    setLoading(false);
  }

  
  setLoading(false);
  
  }

  async function loadProgress(guestId: string) {
    const { data } = await supabase
      .from('completions')
      .select('*')
      .eq('guest_id', guestId);

    if (data) {
      setCompleted(data.map((item) => item.challenge_id));
      setPoints(data.reduce((sum, item) => sum + item.points, 0));
    }
  }

  async function completeChallenge(
    challenge: (typeof CHALLENGES)[number],
    file: File | null = null
  ) {
    if (!participant) {
      alert('Devi prima entrare nel gioco.');
      return;
    }
    if (completed.includes(challenge.id)) return;

    setLoading(true);

    let fileUrl = null;

    if (challenge.requiresProof) {
      if (!file) {
        alert('Devi caricare una foto o un video.');
        setLoading(false);
        return;
      }

      const extension = file.name.split('.').pop();
      const path = `${participant.party_id}/${
        participant.id
      }/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('birthday-album')
        .upload(path, file);

      if (uploadError) {
        alert(uploadError.message);
        setLoading(false);
        return;
      }

      const { data } = supabase.storage
        .from('birthday-album')
        .getPublicUrl(path);

      fileUrl = data.publicUrl;
    }

    const { error } = await supabase.from('completions').insert([
      {
        guest_id: participant.id,
        challenge_id: challenge.id,
        points: challenge.points,
        file_url: fileUrl,
      },
    ]);

    if (error) {
      alert('Sfida già completata o errore: ' + error.message);
    } else {
      setCompleted((prev) => [...prev, challenge.id]);
      setPoints((prev) => prev + challenge.points);

      if (fileUrl) {
        setAlbum((prev) => [...prev, fileUrl]);
      }

      alert('Complimenti! Hai guadagnato ' + challenge.points + ' punti!');
    }

    setLoading(false);
  }

  if (!participant) {
    return (
      <main className="container schermata-ingresso">
                <h1><span className="scintilla">✨</span> The Birthday Game <span className="scintilla">✨</span></h1>
        <p className="sottotitolo">(Fanta diciottesimo)</p>
        <p>Livello 18 sbloccato, ora tocca a te!</p>
        <input
          placeholder="Il tuo nome"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <input
          placeholder="Codice della festa"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />

<button onClick={login} disabled={loading || !name || !code}>
      {loading ? 'Accesso...' : 'Entra nel gioco'}
    </button>
    <p className="nota-premio">Ps. I primi 3 classificati riceveranno un premio.</p>
  </main>

    );
  }

  return (
    <main className="container">
      <h1>✨ The Birthday Game ✨</h1>
<p className="sottotitolo">(Fanta diciottesimo)</p>

      <h2>Ciao, {participant.nome}!</h2>

      <div className="score">⭐ I tuoi punti: {points}</div>
        <button
          className="esci"
          onClick={() => {
            localStorage.removeItem('partecipante');
            setParticipant(null);
            setPoints(0);
            setCompleted([]);
          }}
        >
          Esci
        </button>

      <h2>Le tue sfide</h2>

      <div className="lista-sfide">
        {CHALLENGES.map((challenge) => (
          <div className={completed.includes(challenge.id) ? 'sfida completata' : 'sfida'} key={challenge.id}>
           <h3>
  <span className="badge">{challenge.id}</span> {challenge.title}
</h3>
<p className="punti">{challenge.points} punti</p>

            {completed.includes(challenge.id) ? (
              <span>✅ Completata</span>
            ) : (
              <>
                {challenge.requiresProof && (
                  <input
                    type="file"
                    accept="image/*,video/*"
                    id={`file-${challenge.id}`}
                  />
                )}

                <button
                  disabled={loading}
                  onClick={() => {
                    const fileInput = document.getElementById(
                      `file-${challenge.id}`
                    ) as HTMLInputElement | null;
                    const file = challenge.requiresProof
                      ? fileInput?.files?.[0] ?? null
                      : null;
                    completeChallenge(challenge, file);
                  }}
                >
                  Completa sfida
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <h2>📸 I tuoi caricamenti</h2>

      <div className="album">
        {album.map((url, index) => (
          <a key={index} href={url} target="_blank" rel="noreferrer">
            Visualizza contenuto {index + 1}
          </a>
        ))}
      </div>
    </main>
  );
}
