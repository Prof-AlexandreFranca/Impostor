/*
 * Configuração do projeto Firebase.
 * A aplicação usa somente o Realtime Database.
 * Não utiliza Authentication, Storage ou Cloud Functions.
 */

window.INFILTRADO_FIREBASE_CONFIG = {
  apiKey: "AIzaSyBUbh_BpZGkQ5cnPpwMUi7Eso-yYe6cPF0",
  authDomain: "impostor-61004.firebaseapp.com",
  databaseURL: "https://impostor-61004-default-rtdb.firebaseio.com",
  projectId: "impostor-61004",
  storageBucket: "impostor-61004.firebasestorage.app",
  messagingSenderId: "868079333668",
  appId: "1:868079333668:web:0caa279839ded6ee02c3b1",
  measurementId: "G-YT4EKWH742"
};

window.isFirebaseConfigured = function isFirebaseConfigured() {
  const config = window.INFILTRADO_FIREBASE_CONFIG || {};

  return Boolean(
    config.apiKey &&
    config.databaseURL &&
    config.projectId &&
    config.appId
  );
};
