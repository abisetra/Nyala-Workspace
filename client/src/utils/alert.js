import Swal from 'sweetalert2';
import { C } from '../constants.js';

// Success alert
export const showSuccess = (message, title = 'Berhasil') => {
  return Swal.fire({
    icon: 'success',
    title,
    text: message,
    confirmButtonText: 'OK',
    confirmButtonColor: C.flame,
    background: C.card,
    color: C.text,
  });
};

// Error alert
export const showError = (message, title = 'Gagal') => {
  return Swal.fire({
    icon: 'error',
    title,
    text: message,
    confirmButtonText: 'OK',
    confirmButtonColor: C.flame,
    background: C.card,
    color: C.text,
  });
};

// Warning alert
export const showWarning = (message, title = 'Peringatan') => {
  return Swal.fire({
    icon: 'warning',
    title,
    text: message,
    confirmButtonText: 'OK',
    confirmButtonColor: C.flame,
    background: C.card,
    color: C.text,
  });
};

// Info alert
export const showInfo = (message, title = 'Informasi') => {
  return Swal.fire({
    icon: 'info',
    title,
    text: message,
    confirmButtonText: 'OK',
    confirmButtonColor: C.flame,
    background: C.card,
    color: C.text,
  });
};

// Confirm dialog
export const showConfirm = (message, title = 'Konfirmasi') => {
  return Swal.fire({
    icon: 'question',
    title,
    text: message,
    showCancelButton: true,
    confirmButtonText: 'Ya',
    cancelButtonText: 'Batal',
    confirmButtonColor: C.flame,
    cancelButtonColor: C.mute,
    background: C.card,
    color: C.text,
  });
};

// Simple alert (like window.alert)
export const showAlert = (message, title = '') => {
  return Swal.fire({
    title: title || 'Pemberitahuan',
    text: message,
    confirmButtonText: 'OK',
    confirmButtonColor: C.flame,
    background: C.card,
    color: C.text,
  });
};
