'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';

interface Producto {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  stock: number;
  descripcion: string;
  imagenUrl?: string;
}

interface ItemCarrito {
  producto: Producto;
  cantidad: number;
}

interface PedidoDoc {
  id: string;
  total: number;
  estado: string;
  items: Array<{ nombre: string; cantidad: number; precio: number }>;
}

type SeccionCatalogo = 'inicio' | 'productos' | 'novedades' | 'comunidad' | 'cuenta';

export default function CatalogoPage() {
  const productosRef = useRef<HTMLElement | null>(null);

  const [temaOscuro, setTemaOscuro] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaActiva, setCategoriaActiva] = useState('Todas');
  const [seccionActiva, setSeccionActiva] = useState<SeccionCatalogo>('inicio');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const [pedidosAbiertos, setPedidosAbiertos] = useState(false);
  const [pedidos, setPedidos] = useState<PedidoDoc[]>([]);
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const [mensajePedido, setMensajePedido] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'productos'), orderBy('nombre'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: Producto[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            nombre: String(data.nombre ?? ''),
            categoria: String(data.categoria ?? 'General'),
            precio: Number(data.precio ?? 0),
            stock: Number(data.stock ?? 0),
            descripcion: String(data.descripcion ?? ''),
            imagenUrl: data.imagenUrl ? String(data.imagenUrl) : '',
          };
        });
        setProductos(rows);
        setCargando(false);
        setError(null);
      },
      (err) => {
        setError(err.message);
        setCargando(false);
      }
    );

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!pedidosAbiertos || !user) return;
    const q = query(collection(db, 'pedidos'), where('uid', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: PedidoDoc[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            total: Number(data.total ?? 0),
            estado: String(data.estado ?? 'pendiente'),
            items: Array.isArray(data.items) ? data.items : [],
          };
        });
        setPedidos(rows);
      },
      (err) => setError(err.message)
    );
    return () => unsub();
  }, [pedidosAbiertos, user]);

  const categorias = useMemo(() => {
    const set = new Set<string>(['Todas']);
    productos.forEach((p) => {
      if (p.categoria) set.add(p.categoria);
    });
    return Array.from(set);
  }, [productos]);

  const filtrados = useMemo(() => {
    return productos.filter((p) => {
      const matchCat =
        categoriaActiva === 'Todas' || p.categoria === categoriaActiva;
      const q = busqueda.trim().toLowerCase();
      const matchText =
        !q ||
        p.nombre.toLowerCase().includes(q) ||
        p.descripcion.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }, [productos, busqueda, categoriaActiva]);

  const agregarAlCarrito = (producto: Producto) => {
    setMensajePedido(null);
    setCarrito((prev) => {
      const idx = prev.findIndex((i) => i.producto.id === producto.id);
      if (idx >= 0) {
        const copia = [...prev];
        copia[idx] = {
          ...copia[idx],
          cantidad: Math.min(producto.stock, copia[idx].cantidad + 1),
        };
        return copia;
      }
      return [...prev, { producto, cantidad: 1 }];
    });
  };

  const cambiarCantidad = (id: string, delta: number) => {
    setCarrito((prev) =>
      prev
        .map((i) =>
          i.producto.id === id ? { ...i, cantidad: i.cantidad + delta } : i
        )
        .filter((i) => i.cantidad > 0)
    );
  };

  const totalCarrito = useMemo(
    () =>
      carrito.reduce((acc, i) => acc + i.producto.precio * i.cantidad, 0),
    [carrito]
  );

  const confirmarPedido = async () => {
    if (carrito.length === 0) return;
    if (!user) {
      setError('Inicia sesión en Admin o Cuenta para registrar pedidos.');
      return;
    }

    setEnviandoPedido(true);
    setError(null);
    setMensajePedido(null);

    try {
      await addDoc(collection(db, 'pedidos'), {
        uid: user.uid,
        email: user.email ?? '',
        items: carrito.map((i) => ({
          productoId: i.producto.id,
          nombre: i.producto.nombre,
          precio: i.producto.precio,
          cantidad: i.cantidad,
        })),
        total: totalCarrito,
        estado: 'pendiente',
        creadoEn: serverTimestamp(),
      });
      setCarrito([]);
      setCarritoAbierto(false);
      setMensajePedido('Pedido registrado correctamente.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo enviar el pedido.'
      );
    } finally {
      setEnviandoPedido(false);
    }
  };

  const irAProductos = () => {
    setSeccionActiva('productos');
    productosRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const pageClass = temaOscuro
    ? 'bg-[#071127] text-blue-100'
    : 'bg-white text-blue-950';
  const headerClass = temaOscuro
    ? 'border-blue-500/30 bg-[#071127]/95'
    : 'border-blue-200 bg-white/95';
  const surfaceClass = temaOscuro
    ? 'border-blue-500/30 bg-white/[0.06] text-blue-100 backdrop-blur-xl'
    : 'border-blue-200 bg-white text-blue-950';
  const inputClass = temaOscuro
    ? 'border-blue-400/30 bg-white/10 text-white placeholder:text-blue-200/60'
    : 'border-blue-300 bg-white text-blue-950 placeholder:text-blue-400';

  return (
    <div
      className={`min-h-screen w-full overflow-x-hidden pb-24 transition-colors ${pageClass}`}
    >
      <header
        className={`sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b px-6 py-4 backdrop-blur-md ${headerClass}`}
      >
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            <span className={temaOscuro ? 'text-blue-400' : 'text-blue-700'}>
              E &amp; V
            </span>{' '}
            <span className="text-red-600">Comercial</span>
          </h1>
          <p
            className={`text-xs font-medium ${
              temaOscuro ? 'text-blue-300' : 'text-blue-600'
            }`}
          >
            Catálogo en tiempo real
          </p>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-3 sm:max-w-2xl">
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar producto..."
            className={`min-w-[180px] flex-1 rounded-xl border px-3.5 py-2 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
          />
          <button
            type="button"
            onClick={() => setTemaOscuro((prev) => !prev)}
            className={`shrink-0 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
              temaOscuro
                ? 'border-blue-400/50 bg-blue-600/25 text-blue-100 hover:bg-blue-600/40'
                : 'border-blue-600 bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            {temaOscuro ? 'Modo claro' : 'Modo oscuro'}
          </button>
          <Link
            href="/admin"
            className="shrink-0 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
          >
            Admin
          </Link>
        </div>
      </header>

      <main className="w-full space-y-6 px-6 py-6">
        {seccionActiva === 'novedades' && (
          <section
            className={`rounded-2xl border p-5 ${
              temaOscuro
                ? 'border-blue-500/30 bg-blue-950/50'
                : 'border-blue-200 bg-blue-50/60'
            }`}
          >
            <h2
              className={`text-lg font-bold ${
                temaOscuro ? 'text-blue-300' : 'text-blue-800'
              }`}
            >
              Novedades <span className="text-red-600">E &amp; V</span>
            </h2>
            <p
              className={`mt-1 text-sm ${
                temaOscuro ? 'text-blue-100/85' : 'text-blue-700'
              }`}
            >
              Revisa los últimos productos agregados y el stock actualizado en
              tiempo real.
            </p>
          </section>
        )}

        {seccionActiva === 'comunidad' && (
          <section
            className={`rounded-2xl border p-5 ${
              temaOscuro
                ? 'border-red-500/35 bg-red-950/40'
                : 'border-red-200 bg-red-50/60'
            }`}
          >
            <h2
              className={`text-lg font-bold ${
                temaOscuro ? 'text-red-400' : 'text-red-700'
              }`}
            >
              Comunidad
            </h2>
            <p
              className={`mt-1 text-sm ${
                temaOscuro ? 'text-blue-100/90' : 'text-blue-900'
              }`}
            >
              Promociones, avisos de disponibilidad y atención directa para
              clientes de E &amp; V Comercial.
            </p>
          </section>
        )}

        {seccionActiva === 'cuenta' && (
          <section
            className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${surfaceClass}`}
          >
            <div>
              <h2
                className={`text-lg font-bold ${
                  temaOscuro ? 'text-blue-300' : 'text-blue-800'
                }`}
              >
                Cuenta
              </h2>
              <p
                className={`text-sm ${
                  temaOscuro ? 'text-blue-100/80' : 'text-blue-700'
                }`}
              >
                {user
                  ? `Sesión activa: ${user.email}`
                  : 'No has iniciado sesión. Entra desde Admin para gestionar tu cuenta.'}
              </p>
            </div>
            <Link
              href="/admin"
              className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600"
            >
              Ir a acceso / Admin
            </Link>
          </section>
        )}

        <section ref={productosRef} className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {categorias.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoriaActiva(cat)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                  categoriaActiva === cat
                    ? 'bg-blue-700 text-white'
                    : temaOscuro
                      ? 'border border-blue-500/35 bg-white/[0.06] text-blue-200 hover:border-red-400 hover:text-red-400'
                      : 'border border-blue-200 bg-white text-blue-700 hover:border-red-400 hover:text-red-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {mensajePedido && (
            <div className="rounded-2xl border border-blue-300 bg-blue-50 p-4 text-sm font-medium text-blue-800">
              {mensajePedido}
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {cargando ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className={`h-80 animate-pulse rounded-2xl border ${
                    temaOscuro
                      ? 'border-blue-500/20 bg-white/[0.05]'
                      : 'border-blue-100 bg-blue-50/70'
                  }`}
                />
              ))}
            </div>
          ) : filtrados.length === 0 ? (
            <div
              className={`rounded-2xl border p-10 text-center font-medium ${surfaceClass}`}
            >
              No hay productos disponibles.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {filtrados.map((p) => (
                <article
                  key={p.id}
                  className={`group relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-2xl border shadow-sm transition hover:border-red-500 ${surfaceClass}`}
                >
                  <div
                    className={`relative h-48 w-full overflow-hidden ${
                      temaOscuro ? 'bg-blue-950/60' : 'bg-blue-50'
                    }`}
                  >
                    {p.imagenUrl ? (
                      <img
                        src={p.imagenUrl}
                        alt={p.nombre}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-blue-500">
                        Sin portada
                      </div>
                    )}
                    <span
                      className={`absolute top-3 left-3 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        temaOscuro
                          ? 'border-blue-400/40 bg-[#071127]/85 text-blue-200'
                          : 'border-blue-200 bg-white/90 text-blue-700'
                      }`}
                    >
                      {p.categoria}
                    </span>
                    <span
                      className={`absolute top-3 right-3 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        temaOscuro
                          ? 'border-red-400/40 bg-[#071127]/85 text-red-400'
                          : 'border-red-200 bg-white/90 text-red-600'
                      }`}
                    >
                      Stock: {p.stock}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between space-y-3 p-4">
                    <div>
                      <h2
                        className={`line-clamp-1 text-base font-bold ${
                          temaOscuro ? 'text-white' : 'text-blue-900'
                        }`}
                      >
                        {p.nombre}
                      </h2>
                      {p.descripcion && (
                        <p
                          className={`mt-1 line-clamp-2 text-xs ${
                            temaOscuro ? 'text-blue-200/80' : 'text-blue-700/80'
                          }`}
                        >
                          {p.descripcion}
                        </p>
                      )}
                    </div>

                    <div
                      className={`flex items-center justify-between border-t pt-3 ${
                        temaOscuro ? 'border-blue-500/20' : 'border-blue-100'
                      }`}
                    >
                      <span className="text-lg font-extrabold text-red-600">
                        ${p.precio.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        disabled={p.stock <= 0}
                        onClick={() => agregarAlCarrito(p)}
                        className="rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-600 disabled:opacity-40"
                      >
                        {p.stock > 0 ? 'Agregar' : 'Agotado'}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {carritoAbierto && (
        <div className="fixed inset-0 z-30 flex justify-end bg-blue-950/50 backdrop-blur-xs">
          <aside
            className={`flex h-full w-full max-w-md flex-col justify-between border-l p-5 ${
              temaOscuro
                ? 'border-blue-500/30 bg-[#071127] text-blue-100'
                : 'border-blue-200 bg-white text-blue-950'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                temaOscuro ? 'border-blue-500/25' : 'border-blue-100'
              }`}
            >
              <h2
                className={`text-lg font-bold ${
                  temaOscuro ? 'text-blue-300' : 'text-blue-800'
                }`}
              >
                Carrito
              </h2>
              <button
                type="button"
                onClick={() => setCarritoAbierto(false)}
                className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
              >
                Cerrar
              </button>
            </div>

            <div className="my-4 flex-1 space-y-3 overflow-y-auto">
              {carrito.length === 0 ? (
                <p
                  className={`text-sm ${
                    temaOscuro ? 'text-blue-300' : 'text-blue-600'
                  }`}
                >
                  Tu carrito está vacío.
                </p>
              ) : (
                carrito.map(({ producto, cantidad }) => (
                  <div
                    key={producto.id}
                    className={`flex items-center justify-between rounded-xl border p-3 ${
                      temaOscuro
                        ? 'border-blue-500/25 bg-white/[0.05]'
                        : 'border-blue-100 bg-blue-50/50'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{producto.nombre}</p>
                      <p className="text-xs font-bold text-red-600">
                        ${(producto.precio * cantidad).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => cambiarCantidad(producto.id, -1)}
                        className="rounded-lg border border-blue-300 bg-white px-2 py-0.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        -
                      </button>
                      <span className="text-xs font-bold">{cantidad}</span>
                      <button
                        type="button"
                        onClick={() => cambiarCantidad(producto.id, 1)}
                        className="rounded-lg border border-blue-300 bg-white px-2 py-0.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div
              className={`space-y-3 border-t pt-4 ${
                temaOscuro ? 'border-blue-500/25' : 'border-blue-100'
              }`}
            >
              <div className="flex items-center justify-between text-base font-bold">
                <span>Total</span>
                <span className="text-red-600">${totalCarrito.toFixed(2)}</span>
              </div>
              <button
                type="button"
                disabled={carrito.length === 0 || enviandoPedido}
                onClick={confirmarPedido}
                className="w-full rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-40"
              >
                {enviandoPedido ? 'Enviando...' : 'Confirmar pedido'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {pedidosAbiertos && (
        <div className="fixed inset-0 z-30 flex justify-end bg-blue-950/50 backdrop-blur-xs">
          <aside
            className={`flex h-full w-full max-w-md flex-col justify-between border-l p-5 ${
              temaOscuro
                ? 'border-blue-500/30 bg-[#071127] text-blue-100'
                : 'border-blue-200 bg-white text-blue-950'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                temaOscuro ? 'border-blue-500/25' : 'border-blue-100'
              }`}
            >
              <h2
                className={`text-lg font-bold ${
                  temaOscuro ? 'text-blue-300' : 'text-blue-800'
                }`}
              >
                Mis pedidos
              </h2>
              <button
                type="button"
                onClick={() => setPedidosAbiertos(false)}
                className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
              >
                Cerrar
              </button>
            </div>

            <div className="my-4 flex-1 space-y-3 overflow-y-auto">
              {!user ? (
                <p className="text-sm text-blue-500">
                  Inicia sesión para consultar tus pedidos.
                </p>
              ) : pedidos.length === 0 ? (
                <p className="text-sm text-blue-500">
                  No tienes pedidos registrados.
                </p>
              ) : (
                pedidos.map((ped) => (
                  <div
                    key={ped.id}
                    className={`rounded-xl border p-3 text-sm ${
                      temaOscuro
                        ? 'border-blue-500/25 bg-white/[0.05]'
                        : 'border-blue-200 bg-blue-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>Estado: {ped.estado}</span>
                      <span className="text-red-600">
                        ${ped.total.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-blue-500">
                      {ped.items.length} artículo(s)
                    </p>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      <nav
        className={`fixed right-0 bottom-0 left-0 z-20 flex items-center justify-around gap-1 border-t px-2 py-3 text-[11px] font-semibold backdrop-blur-md sm:text-xs ${headerClass}`}
      >
        <button
          type="button"
          onClick={() => {
            setSeccionActiva('inicio');
            setCategoriaActiva('Todas');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={
            seccionActiva === 'inicio'
              ? 'text-red-600'
              : temaOscuro
                ? 'text-blue-300'
                : 'text-blue-700'
          }
        >
          Inicio
        </button>
        <button
          type="button"
          onClick={irAProductos}
          className={
            seccionActiva === 'productos'
              ? 'text-red-600'
              : temaOscuro
                ? 'text-blue-300'
                : 'text-blue-700'
          }
        >
          Productos
        </button>
        <button
          type="button"
          onClick={() => setSeccionActiva('novedades')}
          className={
            seccionActiva === 'novedades'
              ? 'text-red-600'
              : temaOscuro
                ? 'text-blue-300'
                : 'text-blue-700'
          }
        >
          Novedades
        </button>
        <button
          type="button"
          onClick={() => setSeccionActiva('comunidad')}
          className={
            seccionActiva === 'comunidad'
              ? 'text-red-600'
              : temaOscuro
                ? 'text-blue-300'
                : 'text-blue-700'
          }
        >
          Comunidad
        </button>
        <button
          type="button"
          onClick={() => setCarritoAbierto(true)}
          className={
            temaOscuro
              ? 'text-blue-200 hover:text-red-400'
              : 'text-blue-800 hover:text-red-600'
          }
        >
          Carrito ({carrito.reduce((a, i) => a + i.cantidad, 0)})
        </button>
        <button
          type="button"
          onClick={() => setPedidosAbiertos(true)}
          className={
            temaOscuro
              ? 'text-blue-200 hover:text-red-400'
              : 'text-blue-800 hover:text-red-600'
          }
        >
          Pedido
        </button>
        <button
          type="button"
          onClick={() => setSeccionActiva('cuenta')}
          className={
            seccionActiva === 'cuenta'
              ? 'text-red-600'
              : temaOscuro
                ? 'text-blue-300'
                : 'text-blue-700'
          }
        >
          Cuenta
        </button>
      </nav>
    </div>
  );
}