'use client'
import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'

// --- ⚠️ PEGA TUS LLAVES AQUÍ ⚠️ ---
const SUPABASE_URL = 'https://yzdsfwwdzdnhgbwzdljj.supabase.co' 
const SUPABASE_KEY = 'sb_publishable_mmp8Shgf6BeT4jTPrykyyw_UFNAqqfp' 

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

// --- TIPOS ---
interface Categoria {
  id: string; // UUID de la base de datos
  nombre: string;
  porcentaje: number;
  minimo: number;
}

interface Registro {
  id: number;
  monto: number;
  nota: string;
  fecha: string;
  tipo: 'ingreso' | 'egreso' | 'ajuste';
  categoriaId?: string;
  esAutomatico?: boolean;
}

export default function Home() {
  // --- ESTADOS DE SESIÓN ---
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [isRegistering, setIsRegistering] = useState(false)

  // --- ESTADOS DE LA APP ---
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [historial, setHistorial] = useState<Registro[]>([])
  const [metaMonto, setMetaMonto] = useState(5000)
  const [metaBolsas, setMetaBolsas] = useState<string[]>(['total'])

  // UI
  const [showConfig, setShowConfig] = useState(false)
  const [verDetalleId, setVerDetalleId] = useState<number | null>(null)
  const [step, setStep] = useState(0) // Onboarding
  const [saldosIniciales, setSaldosIniciales] = useState<{[key: string]: number}>({})

  // Formulario
  const [monto, setMonto] = useState<number>(0)
  const [nota, setNota] = useState('')
  const [fecha, setFecha] = useState(new Date().toISOString().split('T')[0])
  const [tipo, setTipo] = useState<'ingreso' | 'egreso'>('ingreso')
  const [esAuto, setEsAuto] = useState(true)
  const [catSel, setCatSel] = useState('')
  
  // Edición
  const [editBolsaId, setEditBolsaId] = useState<string | null>(null)
  const [tempNombre, setTempNombre] = useState('')
  const [tempPorc, setTempPorc] = useState('')
  const [tempMin, setTempMin] = useState('')

  const [mesFiltro] = useState(new Date().getMonth())
  const [anioFiltro] = useState(new Date().getFullYear())

  // --- 1. INICIALIZACIÓN Y CARGA DE DATOS ---
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      if (session) cargarDatosUsuario()
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session) cargarDatosUsuario()
      else {
        setCategorias([])
        setHistorial([])
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const cargarDatosUsuario = async () => {
    setLoading(true)
    try {
      // Cargar Bolsas
      const { data: bolsas } = await supabase.from('bolsas').select('*').order('created_at', { ascending: true })
      if (bolsas) setCategorias(bolsas)

      // Cargar Movimientos
      const { data: movs } = await supabase.from('movimientos').select('*').order('fecha', { ascending: false })
      if (movs) {
        const mapeados: Registro[] = movs.map((m: any) => ({
          id: m.id,
          monto: m.monto,
          nota: m.nota,
          fecha: m.fecha,
          tipo: m.tipo,
          categoriaId: m.categoria_id,
          esAutomatico: m.es_automatico
        }))
        setHistorial(mapeados)
      }

      // Cargar Configuración
      const { data: config } = await supabase.from('user_config').select('*').single()
      if (config) {
        setMetaMonto(config.meta_monto)
        setMetaBolsas(config.meta_bolsas || ['total'])
      }

      if (!bolsas || bolsas.length === 0) setStep(1)
      else setStep(0)

    } catch (error) {
      console.error("Error cargando:", error)
    } finally {
      setLoading(false)
    }
  }

  // --- 2. FUNCIONES DE AUTENTICACIÓN ---
  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setLoginError('')
    
    if (isRegistering) {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) setLoginError(error.message)
      else setLoginError("¡Cuenta creada! Revisa tu correo o inicia sesión.")
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setLoginError(error.message)
    }
    setLoading(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
  }

  // --- 3. FUNCIONES DE BASE DE DATOS (CRUD) ---
  const guardarRegistro = async (m?: number, n?: string, t?: 'ingreso' | 'egreso' | 'ajuste', cId?: string, auto?: boolean) => {
    const finalMonto = m ?? monto
    if (finalMonto <= 0) return

    const nuevoRegistro = {
      id: Date.now(),
      user_id: session.user.id,
      monto: finalMonto,
      nota: n ?? (nota || 'Sin concepto'),
      fecha: fecha,
      tipo: t ?? tipo,
      categoria_id: cId ?? ((tipo === 'egreso' || !esAuto) ? catSel : null),
      es_automatico: auto ?? (tipo === 'ingreso' ? esAuto : false)
    }

    const tempReg: Registro = {
      id: nuevoRegistro.id,
      monto: nuevoRegistro.monto,
      nota: nuevoRegistro.nota,
      fecha: nuevoRegistro.fecha,
      tipo: nuevoRegistro.tipo as any,
      categoriaId: nuevoRegistro.categoria_id || undefined,
      esAutomatico: nuevoRegistro.es_automatico
    }
    setHistorial([tempReg, ...historial])

    const { error } = await supabase.from('movimientos').insert([nuevoRegistro])
    if (error) {
       alert("Error guardando: " + error.message)
       // Revertir en caso de error (opcional)
       setHistorial(historial) 
    }

    setMonto(0); setNota('')
  }

  const guardarBolsa = async () => {
    if(!tempNombre || isNaN(Number(tempPorc))) return
    const p = Number(tempPorc)/100
    const min = Number(tempMin)

    if (editBolsaId) {
      const { error } = await supabase.from('bolsas').update({ nombre: tempNombre, porcentaje: p, minimo: min }).eq('id', editBolsaId)
      if (!error) {
        setCategorias(categorias.map(c => c.id === editBolsaId ? { ...c, nombre: tempNombre, porcentaje: p, minimo: min } : c))
        setEditBolsaId(null)
      }
    } else {
      const { data, error } = await supabase.from('bolsas').insert([{
        user_id: session.user.id,
        nombre: tempNombre,
        porcentaje: p,
        minimo: min
      }]).select()
      
      if (data) setCategorias([...categorias, data[0]])
    }
    setTempNombre(''); setTempPorc(''); setTempMin('')
  }

  const borrarBolsa = async (id: string) => {
    if(!confirm("¿Borrar bolsa?")) return
    const { error } = await supabase.from('bolsas').delete().eq('id', id)
    if (!error) setCategorias(categorias.filter(c => c.id !== id))
  }

  const actualizarMeta = async (monto: number, bolsas: string[]) => {
    setMetaMonto(monto)
    setMetaBolsas(bolsas)
    await supabase.from('user_config').upsert({ 
      user_id: session.user.id, 
      meta_monto: monto, 
      meta_bolsas: bolsas 
    })
  }

  // --- CÁLCULOS ---
  const saldosPorBolsa = useMemo(() => {
    const saldos: {[key: string]: number} = {}
    categorias.forEach(c => saldos[c.id] = 0)
    historial.forEach(r => {
      const val = Math.abs(r.monto)
      if (r.tipo === 'ingreso' || (r.tipo === 'ajuste' && r.monto > 0)) {
        if (r.esAutomatico) categorias.forEach(c => saldos[c.id] += val * c.porcentaje)
        else if (r.categoriaId && saldos[r.categoriaId] !== undefined) saldos[r.categoriaId] += val
      } else {
        if (r.categoriaId && saldos[r.categoriaId] !== undefined) saldos[r.categoriaId] -= val
      }
    })
    return saldos
  }, [historial, categorias])

  const ingresosMesTotal = useMemo(() => historial.filter(r => {
    const f = new Date(r.fecha + 'T00:00:00')
    return r.tipo === 'ingreso' && f.getMonth() === mesFiltro && f.getFullYear() === anioFiltro
  }).reduce((acc, r) => acc + r.monto, 0), [historial, mesFiltro, anioFiltro])

  const progresoActual = metaBolsas.includes('total') ? ingresosMesTotal : metaBolsas.reduce((acc, id) => acc + (saldosPorBolsa[id] || 0), 0)
  const porcMeta = Math.min((progresoActual / metaMonto) * 100, 100)

  // --- RENDERIZADO ---
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50 text-blue-600 font-black text-sm uppercase tracking-widest animate-pulse">Cargando Sistema...</div>

  // PANTALLA DE LOGIN
  if (!session) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-sm bg-white p-8 rounded-[2.5rem] shadow-2xl animate-in fade-in zoom-in duration-500">
        <h1 className="text-3xl font-black text-blue-700 italic mb-2 text-center uppercase">EGO LOBO NEGRO</h1>
        <p className="text-[10px] font-bold text-slate-400 mb-8 text-center uppercase tracking-widest">Control Financiero de Ingeniería</p>
        
        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="text-[9px] font-black uppercase text-blue-900 ml-3 mb-1 block">Correo Electrónico</label>
            <input type="email" value={email} onChange={e=>setEmail(e.target.value)} className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-bold text-slate-700 border-2 border-transparent focus:border-blue-200 transition-all" placeholder="tu@correo.com" required />
          </div>
          <div>
            <label className="text-[9px] font-black uppercase text-blue-900 ml-3 mb-1 block">Contraseña</label>
            <input type="password" value={password} onChange={e=>setPassword(e.target.value)} className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-bold text-slate-700 border-2 border-transparent focus:border-blue-200 transition-all" placeholder="******" required />
          </div>
          {loginError && <div className="bg-red-50 text-red-500 p-3 rounded-xl text-[10px] font-black text-center">{loginError}</div>}
          
          <button type="submit" className="w-full py-5 bg-blue-700 text-white rounded-[2rem] font-black uppercase text-xs shadow-xl shadow-blue-200 active:scale-95 transition-all tracking-widest">
            {isRegistering ? 'Crear Cuenta' : 'Iniciar Sesión'}
          </button>
          
          <p className="text-center text-[10px] font-bold text-slate-400 mt-4 cursor-pointer hover:text-blue-500" onClick={() => setIsRegistering(!isRegistering)}>
            {isRegistering ? '¿Ya tienes cuenta? Inicia sesión' : '¿Nuevo aquí? Crea una cuenta'}
          </p>
        </form>
      </div>
    </div>
  )

  // APP PRINCIPAL
  return (
    <main className="min-h-screen bg-slate-50 p-5 pb-24 font-sans max-w-md mx-auto text-slate-900">
      
      {/* ONBOARDING FLOW */}
      {step > 0 && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-50 flex items-center p-4">
          <div className="bg-white w-full rounded-[2.5rem] p-8 shadow-2xl animate-in zoom-in duration-300">
            {step === 1 && (
              <>
                <h2 className="text-xl font-black text-blue-700 italic mb-2 uppercase tracking-tighter">1. Crea tus Bolsas</h2>
                <div className="mb-4 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <input placeholder="Nombre (Ej: Ahorro)" value={tempNombre} onChange={e=>setTempNombre(e.target.value)} className="w-full bg-transparent text-xs font-black mb-2 outline-none" />
                  <div className="flex gap-2">
                    <input type="number" placeholder="%" value={tempPorc} onChange={e=>setTempPorc(e.target.value)} className="w-1/2 bg-white p-2 rounded-lg text-xs font-black outline-none border" />
                    <input type="number" placeholder="Min S/" value={tempMin} onChange={e=>setTempMin(e.target.value)} className="w-1/2 bg-white p-2 rounded-lg text-xs font-black outline-none border" />
                  </div>
                  <button onClick={guardarBolsa} className="w-full mt-2 py-3 bg-blue-100 text-blue-700 rounded-xl text-[9px] font-black uppercase">+ Agregar Bolsa</button>
                </div>
                <div className="space-y-2 mb-6 max-h-40 overflow-y-auto pr-1">
                  {categorias.map(c => (
                    <div key={c.id} className="flex justify-between items-center bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                      <span className="text-[9px] font-black uppercase ml-1">{c.nombre} ({(c.porcentaje*100).toFixed(0)}%)</span>
                      <button onClick={() => borrarBolsa(c.id)} className="text-red-400 text-xs px-2">✕</button>
                    </div>
                  ))}
                </div>
                <button onClick={() => setStep(2)} disabled={categorias.length === 0} className="w-full py-4 bg-blue-700 text-white rounded-[1.5rem] font-black uppercase text-[10px] disabled:opacity-50 tracking-widest shadow-lg shadow-blue-200">Siguiente: Saldo Inicial</button>
              </>
            )}
            {step === 2 && (
              <>
                <h2 className="text-xl font-black text-blue-700 italic mb-2 uppercase tracking-tighter">2. Saldos Iniciales</h2>
                <p className="text-[10px] font-bold text-slate-400 mb-6 uppercase tracking-widest">¿Cuánto dinero tienes HOY?</p>
                <div className="space-y-3 mb-8 max-h-60 overflow-y-auto pr-1">
                  {categorias.map(c => (
                    <div key={c.id} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                      <span className="text-[10px] font-black text-slate-400 uppercase flex-1 ml-1">{c.nombre}</span>
                      <input type="number" placeholder="0.00" className="w-24 bg-white p-2 rounded-lg text-right font-black text-blue-600 outline-none border-2 border-transparent focus:border-blue-100" onChange={(e) => setSaldosIniciales({...saldosIniciales, [c.id]: Number(e.target.value)})} />
                    </div>
                  ))}
                </div>
                <button onClick={async () => {
                  setLoading(true)
                  const nuevos = []
                  for (const [id, val] of Object.entries(saldosIniciales)) {
                    if (val > 0) nuevos.push({
                      user_id: session.user.id,
                      monto: val,
                      nota: "SALDO INICIAL",
                      fecha: fecha,
                      tipo: 'ingreso',
                      categoria_id: id,
                      es_automatico: false,
                      id: Date.now() + Math.random()
                    })
                  }
                  if(nuevos.length > 0) await supabase.from('movimientos').insert(nuevos)
                  await cargarDatosUsuario()
                  setStep(0)
                  setLoading(false)
                }} className="w-full py-4 bg-green-600 text-white rounded-[1.5rem] font-black uppercase text-[10px] tracking-widest shadow-lg shadow-green-200">¡EMPEZAR AHORA!</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* HEADER */}
      <header className="flex justify-between items-center mb-6 pt-2">
        <div>
           <h1 className="text-2xl font-black text-blue-700 italic leading-none uppercase tracking-tighter">MI CONTROL S/</h1>
           <button onClick={handleLogout} className="text-[9px] font-bold text-slate-400 uppercase underline mt-1 hover:text-red-400 transition-colors">Cerrar Sesión</button>
        </div>
        <button onClick={() => setShowConfig(!showConfig)} className={`p-3 rounded-2xl border transition-all ${showConfig ? 'bg-blue-700 border-blue-700 text-white scale-110 shadow-lg shadow-blue-200' : 'bg-white border-slate-200 text-slate-400'}`}>⚙️</button>
      </header>

      {/* META CARD */}
      <section className="bg-blue-900 rounded-[2.2rem] p-6 mb-6 text-white shadow-2xl relative overflow-hidden">
        <div className="relative z-10">
          <p className="text-[9px] font-black text-blue-300 uppercase tracking-widest mb-1">{metaBolsas.includes('total') ? 'Meta: Ingresos Mensuales' : 'Meta: Ahorro Acumulado'}</p>
          <h2 className="text-2xl font-black italic">S/ {progresoActual.toFixed(2)} <span className="text-xs text-blue-400">/ S/ {metaMonto}</span></h2>
          <div className="h-2 bg-blue-950 rounded-full mt-4 overflow-hidden border border-blue-800">
            <div className="h-full bg-gradient-to-r from-blue-400 to-green-400 transition-all duration-1000" style={{ width: `${porcMeta}%` }}></div>
          </div>
        </div>
      </section>

      {/* CONFIGURACIÓN */}
      {showConfig && (
        <div className="bg-white rounded-[2.2rem] p-6 mb-6 border-2 border-blue-100 space-y-5 animate-in slide-in-from-top-4 duration-300">
          <div className="border-b pb-4">
            <p className="text-[10px] font-black text-blue-900 uppercase mb-3">Ajustar Meta Mensual:</p>
            <input type="number" value={metaMonto} onChange={(e) => actualizarMeta(Number(e.target.value), metaBolsas)} className="w-full p-4 bg-slate-50 rounded-xl font-black text-blue-600 outline-none border-2 border-slate-100 mb-3 focus:border-blue-300 transition-colors" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => actualizarMeta(metaMonto, ['total'])} className={`px-3 py-1.5 rounded-full text-[9px] font-bold border-2 transition-all ${metaBolsas.includes('total') ? 'bg-blue-600 border-blue-600 text-white' : 'text-slate-400 border-slate-100'}`}>Ingresos Mes</button>
              {categorias.map(c => (
                <button key={c.id} onClick={() => {
                  const nuevas = metaBolsas.includes(c.id) ? metaBolsas.filter(x=>x!==c.id) : [...metaBolsas.filter(x=>x!=='total'), c.id]
                  actualizarMeta(metaMonto, nuevas.length ? nuevas : ['total'])
                }} className={`px-3 py-1.5 rounded-full text-[9px] font-bold border-2 transition-all ${metaBolsas.includes(c.id) ? 'bg-blue-600 border-blue-600 text-white' : 'text-slate-400 border-slate-100'}`}>{c.nombre}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[10px] font-black text-blue-900 uppercase mb-3">Mis Bolsas (Editar):</p>
            <div className="mb-4 bg-slate-50 p-4 rounded-2xl border border-slate-100">
              <input placeholder="Nombre" value={tempNombre} onChange={e=>setTempNombre(e.target.value)} className="w-full bg-transparent text-xs font-black mb-2 outline-none" />
              <div className="flex gap-2">
                <input type="number" placeholder="%" value={tempPorc} onChange={e=>setTempPorc(e.target.value)} className="w-1/2 bg-white p-2 rounded-lg text-xs font-black outline-none border focus:border-blue-300 transition-colors" />
                <input type="number" placeholder="Min S/" value={tempMin} onChange={e=>setTempMin(e.target.value)} className="w-1/2 bg-white p-2 rounded-lg text-xs font-black outline-none border focus:border-blue-300 transition-colors" />
              </div>
              <button onClick={guardarBolsa} className="w-full mt-2 py-3 bg-blue-100 text-blue-700 rounded-xl text-[9px] font-black uppercase hover:bg-blue-200 transition-colors">{editBolsaId ? 'Guardar Cambios' : '+ Agregar Bolsa'}</button>
            </div>
            <div className="space-y-2">
              {categorias.map(c => (
                <div key={c.id} className="flex justify-between bg-slate-50 p-3 rounded-xl border border-slate-100 text-[9px] font-bold uppercase items-center">
                  <span>{c.nombre} ({(c.porcentaje*100).toFixed(0)}%) | Min: {c.minimo}</span>
                  <div>
                    <button onClick={()=>{setEditBolsaId(c.id); setTempNombre(c.nombre); setTempPorc((c.porcentaje*100).toString()); setTempMin(c.minimo.toString())}} className="text-blue-400 mr-3 text-sm hover:scale-110 transition-transform">✏️</button>
                    <button onClick={() => borrarBolsa(c.id)} className="text-red-400 text-sm hover:scale-110 transition-transform">✕</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* BOLSAS SLIDER */}
      <div className="flex gap-3 overflow-x-auto pb-6 mb-2 no-scrollbar">
        {categorias.map(c => {
          const saldo = saldosPorBolsa[c.id] || 0
          const bajoMin = saldo <= c.minimo
          return (
            <div key={c.id} className={`min-w-[150px] p-5 rounded-[2rem] border-b-[6px] shadow-lg relative transition-all ${bajoMin ? 'bg-red-50 border-red-600 text-red-900' : 'bg-white border-blue-600'}`}>
              <button onClick={() => {
                const r = prompt(`¿Saldo real en ${c.nombre}?`)
                if(r) guardarRegistro(Math.abs(Number(r)-saldo), "AJUSTE AUDITORÍA", 'ajuste', c.id, false)
              }} className="absolute top-3 right-3 text-[10px] opacity-20 hover:opacity-100 transition-opacity">🔍</button>
              <p className={`text-[9px] font-black uppercase mb-1 ${bajoMin ? 'text-red-400' : 'text-slate-400'}`}>{c.nombre}</p>
              <p className="text-lg font-black tracking-tighter">S/ {saldo.toFixed(2)}</p>
            </div>
          )
        })}
      </div>

      {/* FORMULARIO */}
      <section className="bg-white rounded-[2.5rem] p-7 shadow-xl shadow-blue-900/10 mb-6 border border-white space-y-4">
        <div className="flex justify-between items-center">
          <div className="flex bg-slate-100 p-1 rounded-xl">
            <button onClick={() => setTipo('ingreso')} className={`px-5 py-2 rounded-lg text-[10px] font-black uppercase transition-all ${tipo === 'ingreso' ? 'bg-green-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}>ENTRÓ</button>
            <button onClick={() => setTipo('egreso')} className={`px-5 py-2 rounded-lg text-[10px] font-black uppercase transition-all ${tipo === 'egreso' ? 'bg-red-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}>SALIÓ</button>
          </div>
          {tipo === 'ingreso' && (
            <button onClick={() => setEsAuto(!esAuto)} className={`text-[9px] font-black px-3 py-2 rounded-lg border-2 transition-all ${esAuto ? 'border-green-500 text-green-600 bg-green-50' : 'border-orange-500 text-orange-600 bg-orange-50'}`}>{esAuto ? 'AUTO' : 'MANUAL'}</button>
          )}
        </div>

        {(tipo === 'egreso' || !esAuto) && (
          <select value={catSel} onChange={(e) => setCatSel(e.target.value)} className="w-full text-[11px] font-black text-slate-700 bg-slate-50 p-4 rounded-2xl border-2 border-slate-100 outline-none focus:border-blue-200 transition-colors">
            <option value="">Seleccionar Bolsa</option>
            {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}

        <div className="flex items-center border-b-4 border-slate-100 focus-within:border-blue-500 pb-2 transition-colors">
          <span className="text-3xl font-black text-slate-300 mr-2">S/</span>
          <input type="number" value={monto || ''} placeholder="0.00" className="w-full text-5xl font-black outline-none bg-transparent" onChange={(e) => setMonto(Number(e.target.value))} />
        </div>
        <input type="text" value={nota} placeholder="¿Qué concepto es?" className="w-full text-base font-bold outline-none text-slate-700 bg-slate-50 p-4 rounded-2xl focus:bg-white border-2 border-transparent focus:border-blue-100 transition-all" onChange={(e) => setNota(e.target.value)} />
        <button onClick={() => guardarRegistro()} className={`w-full py-5 rounded-[2rem] font-black text-sm text-white shadow-2xl transition-all active:scale-95 uppercase tracking-widest ${tipo === 'ingreso' ? 'bg-green-600 shadow-green-200 hover:bg-green-500' : 'bg-red-600 shadow-red-200 hover:bg-red-500'}`}>CONFIRMAR {tipo === 'ingreso' ? 'ENTRADA' : 'SALIDA'}</button>
      </section>

      {/* HISTORIAL */}
      <div className="space-y-4">
        {historial.map(r => (
          <div key={r.id} className={`bg-white rounded-[2.2rem] shadow-sm border border-slate-100 overflow-hidden transition-all hover:shadow-md ${r.tipo === 'ajuste' ? 'border-l-8 border-l-orange-400' : ''}`}>
            <div onClick={() => setVerDetalleId(verDetalleId === r.id ? null : r.id)} className="p-5 flex justify-between items-center cursor-pointer active:bg-slate-50">
              <div className="flex-1">
                <p className={`text-sm font-black uppercase leading-none mb-1 ${r.tipo === 'ajuste' ? 'text-orange-600' : 'text-slate-900'}`}>{r.nota}</p>
                <p className="text-[9px] font-bold text-blue-500 uppercase tracking-tight">
                  {r.tipo === 'ajuste' ? '⚠️ Ajuste' : r.tipo === 'ingreso' ? (r.esAutomatico ? '⚡ Automático' : '🎯 Manual') : '💸 Gasto'}
                </p>
              </div>
              <p className={`font-black text-lg ${r.tipo === 'ingreso' || (r.tipo==='ajuste' && r.monto > 0) ? 'text-green-600' : 'text-red-600'}`}>
                {r.tipo === 'ingreso' || (r.tipo==='ajuste' && r.monto > 0) ? '+' : '-'} S/ {Math.abs(r.monto).toFixed(2)}
              </p>
            </div>
            {verDetalleId === r.id && r.tipo === 'ingreso' && r.esAutomatico && (
              <div className="bg-slate-50 p-4 border-t grid grid-cols-2 gap-2 animate-in slide-in-from-top-2">
                {categorias.map(c => (
                  <div key={c.id} className="flex justify-between bg-white p-2 rounded-lg text-[8px] font-black border border-slate-100">
                    <span className="text-slate-400 uppercase px-2">{c.nombre}</span>
                    <span className="text-blue-600 px-2">S/ {(r.monto * c.porcentaje).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </main>
  )
}