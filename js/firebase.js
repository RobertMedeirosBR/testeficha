// Conexão com o Firebase (Firestore + Auth).
// É o único módulo: importa o SDK e deixa db, auth e as funções usadas pelos outros
// arquivos de js/ disponíveis como globais (window).

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, doc, setDoc, getDoc, getDocs, collection, deleteDoc, addDoc, query, orderBy, limit, onSnapshot, updateDoc, deleteField, runTransaction } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyASvo_f-0Y_Eg6yfUNhkR5-SDJt5qxGw5I",
    authDomain: "rpgjornada-dcaa1.firebaseapp.com",
    projectId: "rpgjornada-dcaa1",
    storageBucket: "rpgjornada-dcaa1.firebasestorage.app",
    messagingSenderId: "1089197760653",
    appId: "1:1089197760653:web:f80fb6844697d31e6d02c4"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

Object.assign(window, {
    db, auth,
    doc, setDoc, getDoc, getDocs, collection, deleteDoc, addDoc, query, orderBy, limit, onSnapshot, updateDoc, deleteField, runTransaction,
    onAuthStateChanged, signInWithEmailAndPassword, signOut
});
