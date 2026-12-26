/*
 * Preencha este objeto com a configuração do seu projeto Firebase.
 * A aplicação não usa Authentication, Storage ou Cloud Functions.
 * Para o modo demonstrável, deixe os campos vazios: os dados ficam no navegador.
 */
window.INFILTRADO_FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  databaseURL: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

window.isFirebaseConfigured = function isFirebaseConfigured() {
  const config = window.INFILTRADO_FIREBASE_CONFIG || {};
  return Boolean(config.apiKey && config.databaseURL && config.projectId && config.appId);
};
