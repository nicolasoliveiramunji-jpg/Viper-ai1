"use client";
// Página de SE CADASTRAR (separada da landing e do login).
// Google + e-mail/senha ficam aqui dentro — ver components/AuthPanel.
// É para cá que o botão "Fazer teste grátis" da landing aponta.
import AuthPanel from "../../components/AuthPanel";

export default function CadastroPage() {
  return <AuthPanel initialMode="signup" />;
}
