"use client";
// Página de ENTRAR (separada da landing e do cadastro).
// Google + e-mail/senha ficam aqui dentro — ver components/AuthPanel.
import AuthPanel from "../../components/AuthPanel";

export default function LoginPage() {
  return <AuthPanel initialMode="login" />;
}
