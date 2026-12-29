'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { auth, db } from '@/lib/firebase';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';

const ADMIN_EMAIL = 'jhoanmfhenriquez@gmail.com';

interface Producto {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  stock: number;
  descripcion: string;
  imagenUrl?: string;
}

function comprimirImagenAbase64(
  file: File,
  maxAncho = 900,
  calidad = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const escala = img.width > maxAncho ? maxAncho / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * escala);
        canvas.height = Math.round(img.height * escala);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', calidad));
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      img.src = String(reader.result ?? '');
    };
    reader.onerror = () => reject(new Error('Error al cargar el archivo.'));
    reader.readAsDataURL(file);
  });
}

export default function AdminPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [temaOscuro, setTemaOscuro] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [editId, setEditId] = useState<string | null>(null);

  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('');
  const [precio, setPrecio] = useState('');
  const [stock, setStock] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [imagenUrl, setImagenUrl] = useState('');
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esAdmin =
    !!user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!esAdmin) return;
    setError(null);
    const q = query(collection(db, 'productos'), orderBy('nombre'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: Producto[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            nombre: String(data.nombre ?? ''),
            categoria: String(data.categoria ?? ''),
            precio: Number(data.precio ?? 0),
            stock: Number(data.stock ?? 0),
            descripcion: String(data.descripcion ?? ''),
            imagenUrl: data.imagenUrl ? String(data.imagenUrl) : '',
          };
        });
        setProductos(rows);
      },
      (err) => setError(err.message)
    );
    return () => unsub();
  }, [esAdmin]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: unknown) {
      setLoginError(
        err instanceof Error ? err.message : 'Error al iniciar sesión'
      );
    }
  };

  const handleArchivoFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Selecciona un archivo de imagen válido.');
      return;
    }

    setError(null);
    setSubiendoFoto(true);
    try {
      const base64 = await comprimirImagenAbase64(file);
      if (base64.length > 900_000) {
        setError(
          'La imagen quedó muy pesada para Firestore. Usa una más ligera o pega una URL.'
        );
        return;
      }
      setImagenUrl(base64);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo cargar la foto.'
      );
    } finally {
      setSubiendoFoto(false);
      e.target.value = '';
    }
  };

  const limpiarForm = () => {
    setEditId(null);
    setNombre('');
    setCategoria('');
    setPrecio('');
    setStock('');
    setDescripcion('');
    setImagenUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGuardando(true);

    const payload = {
      nombre: nombre.trim(),
      categoria: categoria.trim(),
      precio: Number(precio) || 0,
      stock: Number(stock) || 0,
      descripcion: descripcion.trim(),
      imagenUrl: imagenUrl.trim(),
    };

    try {
      if (editId) {
        await updateDoc(doc(db, 'productos', editId), payload);
      } else {
        await addDoc(collection(db, 'productos'), payload);
      }
      limpiarForm();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al guardar producto'
      );
    } finally {
      setGuardando(false);
    }
  };

  const iniciarEdicion = (p: Producto) => {
    setEditId(p.id);
    setNombre(p.nombre);
    setCategoria(p.categoria);
    setPrecio(String(p.precio));
    setStock(String(p.stock));
    setDescripcion(p.descripcion);
    setImagenUrl(p.imagenUrl ?? '');
  };

  const handleEliminar = async (id: string) => {
    setError(null);
    try {
      await deleteDoc(doc(db, 'productos', id));
      if (editId === id) limpiarForm();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al eliminar producto'
      );
    }
  };

  const shellClass = temaOscuro
    ? 'bg-[#071127] text-blue-100'
    : 'bg-white text-blue-950';
  const cardClass = temaOscuro
    ? 'border-blue-500/30 bg-white/[0.06] backdrop-blur-xl'
    : 'border-blue-200 bg-white/95 backdrop-blur-md';
  const inputClass = temaOscuro
    ? 'border-blue-400/30 bg-white/10 text-white placeholder:text-blue-200/60'
    : 'border-blue-300 bg-white text-blue-950 placeholder:text-blue-400';

  if (authLoading) {
    return (
      <main
        className={`flex min-h-screen w-full items-center justify-center font-medium ${shellClass}`}
      >
        Cargando sesión...
      </main>
    );
  }

  if (!user || !esAdmin) {
    return (
      <main
        className={`flex min-h-screen w-full items-center justify-center p-6 ${shellClass}`}
      >
        <div
          className={`w-full max-w-md space-y-5 rounded-3xl border p-6 shadow-sm ${cardClass}`}
        >
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-blue-600">
              Acceso <span className="text-red-600">Admin</span>
            </h1>
            <Link
              href="/"
              className="text-sm font-semibold text-blue-600 hover:text-red-600"
            >
              Ver catálogo
            </Link>
          </div>

          {user && !esAdmin && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-700">
              Sesión iniciada como {user.email}, pero no coincide con el correo
              administrador.
            </div>
          )}

          {loginError && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-700">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <input
              required
              type="email"
              placeholder="Correo administrador"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
            />
            <input
              required
              type="password"
              placeholder="Contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white transition hover:bg-red-600"
            >
              Entrar
            </button>
          </form>

          {user && (
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full rounded-xl border border-red-300 bg-red-50 py-2 text-xs font-semibold text-red-600 hover:bg-red-100"
            >
              Cerrar sesión
            </button>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className={`min-h-screen w-full overflow-x-hidden p-6 ${shellClass}`}>
      <div className="w-full space-y-8">
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 ${cardClass}`}
        >
          <div>
            <h1 className="text-2xl font-bold text-blue-600">
              Panel <span className="text-red-600">Administrativo</span>
            </h1>
            <p className="text-xs font-medium text-blue-500">
              Conectado como {user.email}
            </p>
          </div>

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMenuAbierto((prev) => !prev)}
              className="rounded-xl border border-blue-500 bg-blue-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-600"
            >
              Menú
            </button>

            {editId && (
              <button
                type="button"
                onClick={limpiarForm}
                className="rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
              >
                Cancelar edición
              </button>
            )}
            <Link
              href="/"
              className="rounded-xl border border-blue-500 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
            >
              Ver catálogo
            </Link>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              Salir
            </button>

            {menuAbierto && (
              <div
                className={`absolute top-12 left-0 z-30 w-60 rounded-2xl border p-3 shadow-xl ${cardClass}`}
              >
                <p className="mb-2 text-xs font-bold uppercase text-red-600">
                  Herramientas Admin
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTemaOscuro((prev) => !prev);
                    setMenuAbierto(false);
                  }}
                  className="w-full rounded-xl border border-blue-400/40 px-3 py-2 text-left text-sm font-semibold text-blue-600 hover:bg-blue-500/10"
                >
                  {temaOscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                </button>
                <p className="mt-2 px-2 text-[11px] opacity-70">
                  Más herramientas disponibles próximamente.
                </p>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleSubmit}
            className={`grid gap-4 rounded-2xl border p-5 md:grid-cols-2 lg:col-span-2 ${cardClass}`}
          >
            <input
              required
              placeholder="Nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={`rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
            />
            <input
              required
              placeholder="Categoría"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className={`rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
            />
            <input
              required
              type="number"
              step="0.01"
              placeholder="Precio"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              className={`rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
            />
            <input
              required
              type="number"
              placeholder="Stock"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className={`rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
            />

            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleArchivoFoto}
                className="hidden"
              />
              <button
                type="button"
                disabled={subiendoFoto}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {subiendoFoto ? 'Cargando foto...' : 'Cargar foto'}
              </button>

              {imagenUrl && (
                <button
                  type="button"
                  onClick={() => setImagenUrl('')}
                  className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  Quitar foto
                </button>
              )}

              <input
                placeholder="O pega URL de imagen cover (opcional)"
                value={imagenUrl.startsWith('data:') ? '' : imagenUrl}
                onChange={(e) => setImagenUrl(e.target.value)}
                className={`min-w-[220px] flex-1 rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none ${inputClass}`}
              />
            </div>

            <textarea
              placeholder="Descripción"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              rows={3}
              className={`rounded-xl border px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none md:col-span-2 ${inputClass}`}
            />
            <button
              disabled={guardando || subiendoFoto}
              type="submit"
              className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-600 disabled:opacity-50 md:col-span-2"
            >
              {guardando
                ? 'Guardando...'
                : editId
                  ? 'Actualizar producto'
                  : 'Agregar producto'}
            </button>
          </form>

          <div
            className={`relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl border ${cardClass}`}
          >
            <div className="relative h-44 w-full bg-blue-50">
              {imagenUrl ? (
                <img
                  src={imagenUrl}
                  alt={nombre || 'Vista previa'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-blue-500">
                  Vista previa cover
                </div>
              )}
              <span className="absolute top-3 left-3 rounded-full border border-blue-200 bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                {categoria || 'Categoría'}
              </span>
            </div>
            <div className="p-4">
              <p className="text-base font-bold text-blue-600">
                {nombre || 'Nombre del producto'}
              </p>
              <p className="text-sm font-extrabold text-red-600">
                ${(Number(precio) || 0).toFixed(2)}
              </p>
            </div>
          </div>
        </div>

        <div className={`overflow-x-auto rounded-2xl border ${cardClass}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-blue-200/40 font-semibold text-blue-600">
              <tr>
                <th className="p-3">Nombre</th>
                <th className="p-3">Categoría</th>
                <th className="p-3">Precio</th>
                <th className="p-3">Stock</th>
                <th className="p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {productos.map((p) => (
                <tr key={p.id} className="border-b border-blue-200/20">
                  <td className="p-3 font-semibold">{p.nombre}</td>
                  <td className="p-3 text-blue-600">{p.categoria}</td>
                  <td className="p-3 font-bold text-red-600">
                    ${p.precio.toFixed(2)}
                  </td>
                  <td className="p-3">{p.stock}</td>
                  <td className="space-x-2 p-3 text-right">
                    <button
                      type="button"
                      onClick={() => iniciarEdicion(p)}
                      className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEliminar(p.id)}
                      className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
                    >
                      Borrar
                    </button>
                  </td>
                </tr>
              ))}
              {productos.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-blue-600">
                    No hay productos todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}