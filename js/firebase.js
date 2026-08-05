/* ============================================================
   MOONSHOT — Firebase connection
   Uses the gstatic CDN module build (no npm / no build step).
   IMPORTANT: pages that use Firebase must load their script as
   <script type="module"> and the site must be served over a
   server (VS Code "Live Server"), NOT opened as file://
   ============================================================ */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDMifcpEIxKsLIR8bLBUHC8Lu16YeN2XFI",
  authDomain: "moonshot-project-management.firebaseapp.com",
  projectId: "moonshot-project-management",
  storageBucket: "moonshot-project-management.firebasestorage.app",
  messagingSenderId: "796052475329",
  appId: "1:796052475329:web:6d734fc08c736812b1f340"
};
export { firebaseConfig };

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
         sendPasswordResetEmail, signOut, updateProfile,
         updatePassword, reauthenticateWithCredential, EmailAuthProvider };
