import React, { useState, useEffect, useRef } from 'react';
import mqtt from 'mqtt';
import { Thermometer, Power, Activity, Key, LayoutGrid, Mic, MicOff } from 'lucide-react';

export default function App() {
  const [mosqPubStatus, setMosqPubStatus] = useState('DISCONNECT');
  const [flespiStatus, setFlespiStatus] = useState('DISCONNECT');
  const [mosqAuthStatus, setMosqAuthStatus] = useState('DISCONNECT');

  const client2Ref = useRef<mqtt.MqttClient | null>(null);
  const client3Ref = useRef<mqtt.MqttClient | null>(null);

  const [temp, setTemp] = useState(29.6);
  const [humidity, setHumidity] = useState(82.6);

  const [relays, setRelays] = useState([false, false, false, false]);
  const [pola, setPola] = useState(false);
  const [pola2, setPola2] = useState(false);
  const [isListening, setIsListening] = useState(false);

  // Configuration for Flespi
  const [flespiToken, setFlespiToken] = useState('0bxvqktabKTJFS1SEnHMQyr7nVoto2bn4frFFoZxqOE7elWsyvd2EJ7fplanIHvp');
  const [flespiTrigger, setFlespiTrigger] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  
  const logEndRef = useRef<HTMLDivElement>(null);

  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [...prev, `[${time}] ${msg}`]);
  };

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  useEffect(() => {
    addLog('[SYS] Memulai koneksi ke broker...');

    // 1. Mosquitto Public (Test server over WSS requires port 8081)
    const client1 = mqtt.connect('wss://test.mosquitto.org:8081/mqtt', {
      clientId: `mosq_pub_${Math.random().toString(16).slice(2)}`,
    });

    client1.on('connect', () => {
      setMosqPubStatus('CONNECTED');
      addLog('[SYS] Terhubung ke Broker 1 (Mosquitto Pub)');
    });
    client1.on('error', (err) => {
      addLog(`[ERR] Mosquitto Pub error: ${err.message}`);
    });
    client1.on('close', () => {
      setMosqPubStatus('DISCONNECT');
    });

    // 2. Flespi (WebSocket port 443 wss)
    const client2 = mqtt.connect('wss://mqtt.flespi.io', {
      username: flespiToken.trim() || 'invalid',
      password: '',
      clientId: `flespi_web_${Math.random().toString(16).slice(2)}`,
    });
    client2Ref.current = client2;

    client2.on('connect', () => {
      setFlespiStatus('CONNECTED');
      addLog('[SYS] Terhubung ke Broker 2 (Flespi)');
    });
    client2.on('error', (err) => {
      setFlespiStatus('DISCONNECT');
      addLog(`[ERR] Gagal terhubung Flespi: ${err.message}`);
    });
    client2.on('close', () => {
      setFlespiStatus('DISCONNECT');
    });

    // 3. Mosquitto Auth (rw / readwrite)
    const client3 = mqtt.connect('wss://test.mosquitto.org:8081/mqtt', {
      username: 'rw',
      password: 'readwrite',
      clientId: `mosq_auth_${Math.random().toString(16).slice(2)}`,
    });
    client3Ref.current = client3;

    client3.on('connect', () => {
      setMosqAuthStatus('CONNECTED');
      addLog('[SYS] Terhubung ke Broker 3 (Mosquitto Auth)');
    });
    client3.on('error', (err) => {
      addLog(`[ERR] Mosquitto Auth error: ${err.message}`);
    });
    client3.on('close', () => {
      setMosqAuthStatus('DISCONNECT');
    });

    // Simulate sensor data changing slightly every few seconds
    const interval = setInterval(() => {
      setTemp(prev => {
        const variation = (Math.random() * 0.4 - 0.2);
        return parseFloat((prev + variation).toFixed(1));
      });
      setHumidity(prev => {
        const variation = (Math.random() * 0.8 - 0.4);
        return parseFloat((prev + variation).toFixed(1));
      });
    }, 5000);

    return () => {
      client1.end(true);
      client2.end(true);
      client3.end(true);
      clearInterval(interval);
    };
  }, [flespiToken, flespiTrigger]);

  const toggleRelay = (index: number) => {
    const newRelays = [...relays];
    newRelays[index] = !newRelays[index];
    setRelays(newRelays);
    addLog(`[CMD] Relay ${index + 1} diatur ke ${newRelays[index] ? 'ON' : 'OFF'}`);
  };

  const handleReconnectFlespi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!flespiToken) return;
    addLog('[SYS] Menyimpan token Flespi baru dan mencoba ulang koneksi...');
    setFlespiStatus('DISCONNECT');
    setFlespiTrigger(prev => prev + 1);
  };

  const handleDisconnectBroker2 = () => {
    if (client2Ref.current) {
      client2Ref.current.end(true);
      setFlespiStatus('DISCONNECT');
      addLog('[SYS] Diputus manual dari Broker 2 (Flespi)');
    }
  };

  const handleDisconnectBroker3 = () => {
    if (client3Ref.current) {
      client3Ref.current.end(true);
      setMosqAuthStatus('DISCONNECT');
      addLog('[SYS] Diputus manual dari Broker 3 (Mosquitto Auth)');
    }
  };

  const startListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addLog('[ERR] Browser ini tidak mendukung fitur pengenalan suara (Gunakan Chrome).');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'id-ID';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
      addLog('[SYS] Mendengarkan perintah suara...');
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript.toLowerCase();
      addLog(`[VOIC] Terdengar: "${transcript}"`);
      
      if (transcript.includes('nyalakan relay 1') || transcript.includes('nyalakan relay satu')) {
        setRelays(prev => {
           const newR = [...prev];
           newR[0] = true;
           return newR;
        });
        addLog('[CMD] Menyalakan Relay 1 (Perintah Suara)');
      }
      if (transcript.includes('nyalakan pola 1') || transcript.includes('nyalakan pola satu')) {
        setPola(true);
        addLog('[CMD] Menyalakan Pola 1 (Perintah Suara)');
      }
      if (transcript.includes('nyalakan pola 2') || transcript.includes('nyalakan pola dua')) {
        setPola2(true);
        addLog('[CMD] Menyalakan Pola 2 (Perintah Suara)');
      }
    };

    recognition.onerror = (event: any) => {
      addLog(`[ERR] Speech Recognition: ${event.error}`);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  return (
    <div className="min-h-screen bg-[#111111] text-zinc-300 font-sans selection:bg-fuchsia-500/30">
      {/* Top Navbar */}
      <nav className="border-b border-zinc-800 bg-[#161616] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-3 h-8 bg-fuchsia-600 rounded-sm shadow-[0_0_15px_#c026d3]"></div>
          <h1 className="text-xl font-bold tracking-widest text-zinc-100 flex gap-2">
            IOT DASHBOARD <span className="text-fuchsia-500 text-opacity-90 font-light">SISTEM KONTROL</span>
          </h1>
        </div>
        <div className="flex items-center gap-4 text-xs tracking-wider">
          <button 
            onClick={startListening}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all ${
              isListening ? 'bg-fuchsia-500/20 border-fuchsia-500 text-fuchsia-400' : 'bg-zinc-800/50 border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            {isListening ? (
              <>
                <Mic className="w-4 h-4 animate-pulse" />
                <span>MENDENGARKAN...</span>
              </>
            ) : (
              <>
                <MicOff className="w-4 h-4" />
                <span>VOICE COMMAND</span>
              </>
            )}
          </button>
          <span className="text-zinc-500 hidden sm:inline">WEB BROKER</span>
          <div className="flex items-center gap-2 border border-emerald-900/50 bg-emerald-950/20 px-3 py-1 rounded-full">
            <span className="text-zinc-400">STATUS SISTEM</span>
            <span className="text-emerald-500 font-bold">AKTIF</span>
          </div>
        </div>
      </nav>

      {/* Broker Status Bar */}
      <div className="border-b border-zinc-800/80 bg-[#141414] px-6 py-3 flex divide-x divide-zinc-800">
        <BrokerStatus name="MOSQUITTO PUB" status={mosqPubStatus} />
        <BrokerStatus 
          name="FLESPI" 
          status={flespiStatus} 
          onDisconnect={handleDisconnectBroker2} 
        />
        <BrokerStatus 
          name="MOSQUITTO AUTH" 
          status={mosqAuthStatus} 
          onDisconnect={handleDisconnectBroker3} 
        />
      </div>

      {/* Main Content Grid */}
      <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 max-w-screen-2xl mx-auto">
        
        {/* Left Column (Sensors + Config) */}
        <div className="md:col-span-4 flex flex-col gap-6">
          <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-zinc-800/50 relative overflow-hidden">
             <div className="flex items-center gap-2 mb-8 text-zinc-400 text-sm tracking-widest font-semibold uppercase">
               <Activity className="w-4 h-4 text-fuchsia-400" />
               <h2>Data Sensor</h2>
               <Thermometer className="w-12 h-12 text-zinc-800 absolute top-4 right-4" />
             </div>

             <div className="mb-8">
               <p className="text-fuchsia-400 text-xs font-bold tracking-widest uppercase mb-1">Temperatur Suhu</p>
               <div className="flex items-baseline gap-1 mb-2">
                 <span className="text-6xl font-light text-fuchsia-100">{temp}</span>
                 <span className="text-2xl text-zinc-500">°C</span>
               </div>
               <div className="h-1 bg-zinc-800 rounded-full w-full overflow-hidden">
                 <div className="h-full bg-fuchsia-500 shadow-[0_0_10px_#d946ef]" style={{ width: `${(temp / 50) * 100}%` }}></div>
               </div>
             </div>

             <div>
               <p className="text-fuchsia-400 text-xs font-bold tracking-widest uppercase mb-1">Kelembapan Udara</p>
               <div className="flex items-baseline gap-1 mb-2">
                 <span className="text-6xl font-light text-fuchsia-100">{humidity}</span>
                 <span className="text-2xl text-zinc-500">%</span>
               </div>
               <div className="h-1 bg-zinc-800 rounded-full w-full overflow-hidden">
                 <div className="h-full bg-fuchsia-500 shadow-[0_0_10px_#d946ef]" style={{ width: `${humidity}%` }}></div>
               </div>
             </div>
          </div>

          <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-zinc-800/50">
             <div className="flex items-center gap-2 mb-6 text-zinc-400 text-sm tracking-widest font-semibold uppercase">
               <Key className="w-4 h-4 text-zinc-500" />
               <h2>Konfigurasi Flespi</h2>
             </div>
             
             <p className="text-xs text-zinc-500 italic mb-4">Masukkan Token Flespi untuk mengaktifkan broker eksternal (Broker 2).</p>
             <form onSubmit={handleReconnectFlespi} className="flex flex-col gap-3">
               <input 
                  type="password" 
                  value={flespiToken}
                  onChange={(e) => setFlespiToken(e.target.value)}
                  placeholder="Token Flespi..."
                  className="bg-zinc-900 border border-zinc-700/50 rounded-lg px-4 py-2 text-sm text-zinc-300 focus:outline-none focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500 transition-all font-mono"
               />
               <button 
                 type="submit"
                 className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 uppercase tracking-widest text-xs font-bold py-2 rounded-lg transition-colors border border-zinc-700"
               >
                 Aktifkan Flespi
               </button>
             </form>
          </div>
        </div>

        {/* Middle Column (Relays + Patterns) */}
        <div className="md:col-span-5 flex flex-col gap-6">
          <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-zinc-800/50 flex flex-col h-full">
            <div className="flex items-center gap-2 mb-8 text-zinc-400 text-sm tracking-widest font-semibold uppercase">
               <Power className="w-4 h-4 text-fuchsia-400" />
               <h2>Kontrol Relay</h2>
             </div>

             <div className="grid grid-cols-2 gap-4 flex-1">
               {relays.map((isOn, index) => (
                 <button
                   key={index}
                   onClick={() => toggleRelay(index)}
                   className={`rounded-xl flex flex-col items-center justify-center gap-2 transition-all duration-300 border ${
                     isOn 
                       ? 'bg-fuchsia-500/10 border-fuchsia-500/50 shadow-[inset_0_0_20px_rgba(217,70,239,0.1)]' 
                       : 'bg-[#222222] border-zinc-800/50 hover:bg-[#2a2a2a]'
                   }`}
                 >
                   <span className={`text-xs font-bold tracking-widest ${isOn ? 'text-fuchsia-400' : 'text-zinc-500'}`}>
                     RELAY {index + 1}
                   </span>
                   <span className={`text-3xl font-bold tracking-wider ${isOn ? 'text-fuchsia-100' : 'text-zinc-600'}`}>
                     {isOn ? 'ON' : 'OFF'}
                   </span>
                 </button>
               ))}
             </div>
          </div>

          <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-zinc-800/50">
             <div className="flex items-center gap-2 mb-6 text-zinc-400 text-sm tracking-widest font-semibold uppercase">
               <LayoutGrid className="w-4 h-4 text-fuchsia-400" />
               <h2>Pola Lampu</h2>
             </div>

             <div className="flex flex-col gap-3">
               <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                 <span className="text-zinc-300 text-sm font-medium">Pola 1: Kiri ke Kanan</span>
                 <button 
                   onClick={() => setPola(!pola)}
                   className={`w-12 h-6 rounded-full transition-colors relative ${pola ? 'bg-fuchsia-500' : 'bg-zinc-700'}`}
                 >
                   <span className={`absolute top-1 transform transition-transform w-4 h-4 bg-white rounded-full ${pola ? 'left-7' : 'left-1'}`} />
                 </button>
               </div>

               <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                 <span className="text-zinc-300 text-sm font-medium">Pola 2: Strobe Mode</span>
                 <button 
                   onClick={() => setPola2(!pola2)}
                   className={`w-12 h-6 rounded-full transition-colors relative ${pola2 ? 'bg-fuchsia-500' : 'bg-zinc-700'}`}
                 >
                   <span className={`absolute top-1 transform transition-transform w-4 h-4 bg-white rounded-full ${pola2 ? 'left-7' : 'left-1'}`} />
                 </button>
               </div>
             </div>
          </div>
        </div>

        {/* Right Column (Logs) */}
        <div className="md:col-span-3 flex flex-col gap-6">
          <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-zinc-800/50 h-full flex flex-col max-h-[85vh]">
            <div className="flex items-center gap-2 mb-6 text-zinc-400 text-sm tracking-widest font-semibold uppercase">
               <Activity className="w-4 h-4 text-fuchsia-400" />
               <h2>Log Aktifitas</h2>
             </div>

             <div className="flex-1 bg-[#151515] rounded-xl border border-zinc-800 p-4 overflow-y-auto space-y-3 font-mono text-xs">
               {logs.map((log, i) => (
                 <div key={i} className="flex gap-3 text-zinc-400">
                   <div className="mt-1"></div>
                   <span dangerouslySetInnerHTML={{ 
                     __html: log
                        .replace(/\[SYS\]/g, '<span class="text-zinc-500">[SYS]</span>')
                        .replace(/\[ERR\]/g, '<span class="text-red-500">[ERR]</span>')
                        .replace(/\[CMD\]/g, '<span class="text-fuchsia-400">[CMD]</span>')
                        .replace(/Flespi/g, '<span class="text-fuchsia-300">Flespi</span>')
                    }} />
                 </div>
               ))}
               <div ref={logEndRef} />
             </div>
          </div>
        </div>

      </div>
    </div>
  );
}

function BrokerStatus({ name, status, onDisconnect }: { name: string, status: string, onDisconnect?: () => void }) {
  const isConnected = status === 'CONNECTED';
  return (
    <div className="flex-1 px-8 py-2 flex items-center justify-between first:pl-2 last:pr-2">
      <span className="text-xs font-semibold tracking-widest text-zinc-500">{name}</span>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold tracking-widest ${isConnected ? 'text-emerald-500' : 'text-red-500'}`}>
            {status}
          </span>
          <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-red-500 shadow-[0_0_8px_#ef4444]'} animate-pulse`} />
        </div>
        {onDisconnect && isConnected && (
          <button 
            onClick={onDisconnect}
            className="text-[10px] font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 px-2 py-0.5 rounded tracking-wider transition-colors ml-2"
          >
            DISCONNECT
          </button>
        )}
      </div>
    </div>
  );
}
