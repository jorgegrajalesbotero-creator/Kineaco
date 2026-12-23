import { DeleteAccountPage } from "@/components/legal/DeleteAccountPage";

export const metadata = { title: "Eliminar cuenta · Kineaco" };

// Página pública que pide Google Play: cómo borrar la cuenta con o sin la app
export default function EliminarCuentaPage() {
  return <DeleteAccountPage />;
}
