# Langkah pagi — faucet Sepolia (hanya dipakai bila faucet agent-side gagal malam ini)

Status malam 2 Des 2026: faucet agent-side dicoba 3 jalur (API faucet kosong;
Zalalena + pk910 PoW terhalang verifikasi Cloudflare di browser Muse,
diulang di browser kedua). Bila saldo deployer tetap 0 pagi ini, user cukup
melakukan SATU langkah paste-alamat di bawah — setelah itu Muse yang
deploy + verifikasi + smoke test.

Deployer (wallet testnet khusus proyek ini, bukan wallet user):

```
0x9CD7F6EF72D673E983388Bc12945F810d199B9f7
```

## Langkah 1 (satu-satunya langkah user untuk faucet)

Perangkat: **PC**. Aplikasi: **Chrome** (browser yang sudah login akun
Google kamu).

1. Buka alamat ini persis:

```
https://cloud.google.com/application/web3/faucet/ethereum-sepolia
```

2. Di kolom alamat wallet ("Wallet address" / "Enter your wallet address"),
   tempel alamat deployer di atas (0x9CD7...B9f7 — cek 4 karakter pertama
   `0x9C` dan 4 terakhir `B9f7`).
3. Selesaikan captcha bila muncul, lalu klik tombol klaim/request.
   Hasil yang diharapkan: pesan sukses dan ±0,05 Sepolia ETH masuk ke
   alamat itu dalam beberapa menit (gratis, testnet saja, tidak ada
   pembayaran).
4. Kabari Muse di chat ZAMA SEASON 5: "faucet sudah" — Muse cek saldo
   on-chain, lalu deploy kontrak Shadow Fleet ke Sepolia, verifikasi di
   Etherscan, smoke test, dan laporkan alamat kontraknya di sini.

Jangan kirim seed phrase/private key apa pun — faucet resmi tidak pernah
memintanya. Jangan pakai wallet mainnet kamu untuk ini.
