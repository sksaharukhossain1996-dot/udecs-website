import { useCallback, useEffect, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GoogleAuthProvider, getAuth, signInWithCustomToken, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getApps, initializeApp } from "firebase/app";
import { doc, getDocFromServer, initializeFirestore } from "firebase/firestore";
import { getAnalytics } from "firebase/analytics";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var firebase_applet_config_default = {
	projectId: "udecs-store",
	appId: "1:859203239571:web:9ebdafe1c6a28ad2a41766",
	apiKey: "AIzaSyANRNCASxjGE-IZSLdCws_6W4VpjemO1aI",
	authDomain: "udecs-store.firebaseapp.com",
	storageBucket: "udecs-store.firebasestorage.app",
	messagingSenderId: "859203239571",
	measurementId: "G-C4ER2KX5SD",
	oAuthClientId: "859203239571-o53emdth2bfi7hlmt5dsscplm4f8j4sh.apps.googleusercontent.com",
	recaptchaSiteKey: ""
};
//#endregion
//#region src/firebase/config.ts
var app$1 = initializeApp(firebase_applet_config_default);
var db = initializeFirestore(app$1, { experimentalAutoDetectLongPolling: true }, firebase_applet_config_default.firestoreDatabaseId);
var auth = getAuth(app$1);
new GoogleAuthProvider();
try {
	if (typeof window !== "undefined" && firebase_applet_config_default.measurementId) getAnalytics(app$1);
} catch (e) {
	console.warn("Analytics not initialised:", e);
}
var GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.modify"];
var gmailProvider = new GoogleAuthProvider();
GMAIL_SCOPES.forEach((scope) => {
	gmailProvider.addScope(scope);
});
async function testConnection() {
	try {
		await getDocFromServer(doc(db, "test", "connection"));
		console.log("Firebase Firestore connection established successfully.");
		return true;
	} catch (error) {
		if (error instanceof Error && error.message.includes("the client is offline")) console.error("Please check your Firebase configuration.");
		else console.log("Firebase test connection response received:", error);
		return false;
	}
}
testConnection();
//#endregion
//#region src/firebase/firestoreService.ts
var ADMIN_EMAILS = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
//#endregion
//#region src/customer-stage/customerIdentity.ts
var name = "udecs-customer-stage";
var app = getApps().find((a) => a.name === name) || initializeApp(firebase_applet_config_default, name);
getAuth(app);
initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, firebase_applet_config_default.firestoreDatabaseId);
//#endregion
//#region src/customer-stage/orderRuntime.ts
var ORDER_SERVICE_ORIGIN = "https://udecs-orders-api.sksaharukhossain1996.workers.dev";
//#endregion
//#region src/components/admin/OwnerLoginFlow.tsx
var OTP_KEY = "udecs.admin.otpAt";
var SKIP_KEY = "udecs.admin.pinSkipped";
var OTP_WINDOW_MS = 432e5;
var readOtp = (uid) => {
	try {
		const v = JSON.parse(sessionStorage.getItem(OTP_KEY) || "null");
		return !!v && v.uid === uid && Date.now() - Number(v.at) < OTP_WINDOW_MS;
	} catch {
		return false;
	}
};
var markOtp = (uid) => {
	try {
		sessionStorage.setItem(OTP_KEY, JSON.stringify({
			uid,
			at: Date.now()
		}));
	} catch {}
};
var card = "border border-[#A9CBE8] rounded-xl max-w-md w-full p-6 sm:p-8 shadow-2xl relative space-y-4 text-[#0B2742]";
var cardBg = { background: "linear-gradient(180deg,#EAF4FE 0%,#D9EAFA 100%)" };
var input = "w-full rounded-lg border border-[#A9CBE8] bg-white p-3 text-base text-[#0B2742]";
var primary = "w-full text-white px-4 py-3 rounded-lg font-semibold disabled:opacity-50";
var primaryBg = { background: "linear-gradient(180deg,#1E4E7E 0%,#123354 100%)" };
var ghost = "w-full border border-[#A9CBE8] px-4 py-3 rounded-lg font-semibold bg-white text-[#123354]";
function OwnerLoginFlow({ user, onPass, onClose, onGoogle, googleBusy, googleError, initialStep, seed }) {
	const [step, setStep] = useState(initialStep || "login");
	const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [note, setNote] = useState("");
	const [email, setEmail] = useState(seed?.email || ADMIN_EMAILS[0] || ""), [pw, setPw] = useState(seed?.password || "");
	const [code, setCode] = useState(seed?.code || ""), [pin, setPin] = useState(seed?.pin || ""), [pin2, setPin2] = useState(seed?.pin || "");
	const [sentAt, setSentAt] = useState(0);
	const accountEmail = (user?.email || email || "").toLowerCase();
	const call = useCallback(async (path, body, token) => {
		const r = await fetch(ORDER_SERVICE_ORIGIN + path, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...token ? { Authorization: "Bearer " + token } : {}
			},
			body: JSON.stringify(body)
		});
		const d = await r.json().catch(() => ({}));
		if (!r.ok) throw Error(d?.error || "Request failed (" + r.status + ")");
		return d;
	}, []);
	const sendCode = useCallback(async (target) => {
		setBusy(true);
		setErr("");
		setNote("");
		try {
			const d = await call("/api/auth/em-otp/start", { email: target });
			setSentAt(Date.now());
			setStep("otp");
			setNote("6-digit code bheja gaya hai " + target + " par. " + Math.round((d?.expiresInSeconds || 600) / 60) + " minute tak valid hai.");
		} catch (e) {
			setErr(e?.message || "Code could not be sent.");
		} finally {
			setBusy(false);
		}
	}, [call]);
	useEffect(() => {
		if (!user) {
			setStep("login");
			return;
		}
		const uid = user.uid;
		if (readOtp(uid)) {
			(async () => {
				try {
					const token = await auth.currentUser?.getIdToken();
					if ((await call("/api/auth/pin/status", {}, token))?.hasPin) {
						onPass();
						return;
					}
				} catch {}
				setStep("pin");
			})();
			return;
		}
		setStep("unlock");
		(async () => {
			try {
				const token = await auth.currentUser?.getIdToken();
				if (!(await call("/api/auth/pin/status", {}, token))?.hasPin) {
					setStep("otp");
					sendCode(accountEmail);
				}
			} catch {
				setStep("otp");
				sendCode(accountEmail);
			}
		})();
	}, [user?.uid]);
	async function passwordLogin(e) {
		e.preventDefault();
		setErr("");
		setBusy(true);
		const n = email.trim().toLowerCase();
		try {
			if (!ADMIN_EMAILS.includes(n)) throw Error("Use your authorized UDECS owner email.");
			const r = await signInWithEmailAndPassword(auth, n, pw);
			setPw("");
			if (!r.user.emailVerified || !ADMIN_EMAILS.includes((r.user.email || "").toLowerCase())) {
				await signOut(auth);
				throw Error("Owner email verification required.");
			}
		} catch (e) {
			setPw("");
			setErr(e?.code === "auth/invalid-credential" ? "User ID ya app password galat hai. Ye Gmail password nahi hai." : e?.message || "Sign-in failed.");
		} finally {
			setBusy(false);
		}
	}
	async function verifyCode(e) {
		e.preventDefault();
		setErr("");
		setBusy(true);
		try {
			await call("/api/auth/em-otp/verify", {
				email: accountEmail,
				code: code.trim()
			});
			if (user) markOtp(user.uid);
			setCode("");
			try {
				const token = await auth.currentUser?.getIdToken();
				if ((await call("/api/auth/pin/status", {}, token))?.hasPin) {
					onPass();
					return;
				}
			} catch {}
			setStep("pin");
		} catch (e) {
			setErr(e?.message || "Code did not match.");
		} finally {
			setBusy(false);
		}
	}
	async function savePin(skip = false) {
		setErr("");
		if (skip) {
			if (user) try {
				sessionStorage.setItem(SKIP_KEY, user.uid);
			} catch {}
			onPass();
			return;
		}
		if (pin.length !== 4) return setErr("4 digit PIN daalein.");
		if (pin !== pin2) return setErr("Dono PIN same nahi hain.");
		setBusy(true);
		try {
			const token = await auth.currentUser?.getIdToken();
			await call("/api/auth/pin/set", { pin }, token);
			setPin("");
			setPin2("");
			onPass();
		} catch (e) {
			setErr(e?.message || "PIN save nahi hua.");
		} finally {
			setBusy(false);
		}
	}
	async function pinUnlock(e) {
		e.preventDefault();
		setErr("");
		setBusy(true);
		try {
			const d = await call("/api/auth/pin/login", {
				email: accountEmail,
				pin
			});
			if (!d?.token) throw Error("PIN login did not return a session.");
			await signInWithCustomToken(auth, d.token);
			if (auth.currentUser) markOtp(auth.currentUser.uid);
			onPass();
		} catch (e) {
			setPin("");
			setErr(e?.message || "PIN did not match.");
		} finally {
			setBusy(false);
		}
	}
	const digits = (v, n) => v.replace(/\D/g, "").slice(0, n);
	const canResend = Date.now() - sentAt >= 6e4;
	return /* @__PURE__ */ jsx("div", {
		className: "fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1913]/70 backdrop-blur-sm",
		children: /* @__PURE__ */ jsxs("div", {
			className: card,
			style: cardBg,
			children: [
				/* @__PURE__ */ jsx("button", {
					onClick: onClose,
					"aria-label": "Close login",
					className: "absolute top-3 right-3 w-9 h-9 rounded-full border border-red-300 bg-red-50 text-red-700 font-bold",
					children: "✕"
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "text-center space-y-1",
					children: [
						/* @__PURE__ */ jsx("img", {
							src: "./UDECS_Logo_Premium_Transparent.png",
							alt: "UDECS",
							className: "h-14 mx-auto"
						}),
						/* @__PURE__ */ jsx("h2", {
							className: "text-xl font-bold",
							children: "UDECS Management"
						}),
						/* @__PURE__ */ jsx("p", {
							className: "text-xs text-[#33587A]",
							children: step === "login" ? "Step 1 of 3 · sign in" : step === "otp" ? "Step 2 of 3 · email code" : step === "pin" ? "Step 3 of 3 · set your PIN" : "PIN se unlock"
						})
					]
				}),
				err && /* @__PURE__ */ jsx("p", {
					role: "alert",
					className: "p-3 rounded bg-red-50 text-red-800 text-sm break-words",
					children: err
				}),
				note && !err && /* @__PURE__ */ jsx("p", {
					role: "status",
					className: "p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words",
					children: note
				}),
				step === "login" && /* @__PURE__ */ jsxs(Fragment, { children: [
					/* @__PURE__ */ jsxs("form", {
						onSubmit: passwordLogin,
						className: "space-y-3",
						children: [
							/* @__PURE__ */ jsxs("label", {
								className: "block text-sm",
								children: ["User ID", /* @__PURE__ */ jsx("input", {
									className: input,
									type: "email",
									autoComplete: "username",
									value: email,
									disabled: busy,
									onChange: (e) => setEmail(e.target.value),
									required: true
								})]
							}),
							/* @__PURE__ */ jsxs("label", {
								className: "block text-sm",
								children: ["Password (app password, Gmail nahi)", /* @__PURE__ */ jsx("input", {
									className: input,
									type: "password",
									autoComplete: "current-password",
									value: pw,
									disabled: busy,
									onChange: (e) => setPw(e.target.value),
									required: true
								})]
							}),
							/* @__PURE__ */ jsx("button", {
								className: primary,
								style: primaryBg,
								disabled: busy || !pw,
								children: busy ? "Checking..." : "Sign in"
							})
						]
					}),
					/* @__PURE__ */ jsx("p", {
						className: "text-center text-xs text-[#33587A]",
						children: "ya"
					}),
					/* @__PURE__ */ jsx("button", {
						type: "button",
						className: ghost,
						disabled: googleBusy,
						onClick: onGoogle,
						children: googleBusy ? "Google..." : "Sign in with Google"
					}),
					googleError && /* @__PURE__ */ jsx("p", {
						className: "text-xs text-red-700 break-words",
						children: googleError
					})
				] }),
				step === "otp" && /* @__PURE__ */ jsxs("form", {
					onSubmit: verifyCode,
					className: "space-y-3",
					children: [
						/* @__PURE__ */ jsxs("p", {
							className: "text-sm",
							children: ["Code bheja gaya: ", /* @__PURE__ */ jsx("b", {
								className: "break-all",
								children: accountEmail
							})]
						}),
						/* @__PURE__ */ jsxs("label", {
							className: "block text-sm",
							children: ["6-digit code", /* @__PURE__ */ jsx("input", {
								className: input + " tracking-[0.5em] text-center text-lg",
								inputMode: "numeric",
								autoComplete: "one-time-code",
								value: code,
								disabled: busy,
								onChange: (e) => setCode(digits(e.target.value, 6)),
								placeholder: "------"
							})]
						}),
						/* @__PURE__ */ jsx("button", {
							className: primary,
							style: primaryBg,
							disabled: busy || code.length !== 6,
							children: busy ? "Checking..." : "Verify code"
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "flex gap-2",
							children: [/* @__PURE__ */ jsx("button", {
								type: "button",
								className: ghost,
								disabled: busy || !canResend,
								onClick: () => void sendCode(accountEmail),
								children: canResend ? "Resend code" : "Resend in " + Math.max(1, Math.ceil((6e4 - (Date.now() - sentAt)) / 1e3)) + "s"
							}), /* @__PURE__ */ jsx("button", {
								type: "button",
								className: ghost,
								disabled: busy,
								onClick: async () => {
									await signOut(auth);
									setStep("login");
								},
								children: "Use password"
							})]
						})
					]
				}),
				step === "pin" && /* @__PURE__ */ jsxs("form", {
					onSubmit: (e) => {
						e.preventDefault();
						savePin(false);
					},
					className: "space-y-3",
					children: [
						/* @__PURE__ */ jsx("p", {
							className: "text-sm",
							children: "Agli baar sirf 4 digit PIN se login. PIN hashed save hota hai; 5 galat par lock."
						}),
						/* @__PURE__ */ jsxs("label", {
							className: "block text-sm",
							children: ["4-digit PIN", /* @__PURE__ */ jsx("input", {
								className: input + " tracking-[0.6em] text-center text-xl",
								inputMode: "numeric",
								type: "password",
								value: pin,
								disabled: busy,
								onChange: (e) => setPin(digits(e.target.value, 4)),
								placeholder: "----"
							})]
						}),
						/* @__PURE__ */ jsxs("label", {
							className: "block text-sm",
							children: ["Repeat PIN", /* @__PURE__ */ jsx("input", {
								className: input + " tracking-[0.6em] text-center text-xl",
								inputMode: "numeric",
								type: "password",
								value: pin2,
								disabled: busy,
								onChange: (e) => setPin2(digits(e.target.value, 4)),
								placeholder: "----"
							})]
						}),
						/* @__PURE__ */ jsx("button", {
							className: primary,
							style: primaryBg,
							disabled: busy || pin.length !== 4 || pin2.length !== 4,
							children: busy ? "Saving..." : "Save PIN and open dashboard"
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							className: ghost,
							disabled: busy,
							onClick: () => void savePin(true),
							children: "Set the PIN later"
						})
					]
				}),
				step === "unlock" && /* @__PURE__ */ jsxs("form", {
					onSubmit: pinUnlock,
					className: "space-y-3",
					children: [
						/* @__PURE__ */ jsxs("p", {
							className: "text-sm",
							children: [
								"Namaste ",
								/* @__PURE__ */ jsx("b", {
									className: "break-all",
									children: accountEmail
								}),
								". PIN daal kar dashboard kholein."
							]
						}),
						/* @__PURE__ */ jsxs("label", {
							className: "block text-sm",
							children: ["4-digit PIN", /* @__PURE__ */ jsx("input", {
								className: input + " tracking-[0.6em] text-center text-xl",
								inputMode: "numeric",
								type: "password",
								autoFocus: true,
								value: pin,
								disabled: busy,
								onChange: (e) => setPin(digits(e.target.value, 4)),
								placeholder: "----"
							})]
						}),
						/* @__PURE__ */ jsx("button", {
							className: primary,
							style: primaryBg,
							disabled: busy || pin.length !== 4,
							children: busy ? "Checking..." : "Unlock"
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							className: ghost,
							disabled: busy,
							onClick: () => void sendCode(accountEmail),
							children: "Email code bhejo (PIN bhool gaye)"
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							className: "text-xs text-[#33587A] underline w-full",
							disabled: busy,
							onClick: async () => {
								await signOut(auth);
								setStep("login");
							},
							children: "Doosre account se sign in"
						})
					]
				})
			]
		})
	});
}
//#endregion
//#region preview/login-entry.tsx
var noop = () => {};
var banner = `<div class="max-w-md mx-auto mb-3 p-3 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-sm"><b>PREVIEW</b> - management login ka naya flow. Kuch deploy nahi hua; live login abhi jaisa hai waisa hai.</div>`;
function block(title, step, seed) {
	return `<div class="max-w-md mx-auto mb-6"><h3 class="text-lg font-bold text-slate-800 mb-2">${title}</h3><div class="border border-dashed border-slate-300 rounded-xl p-2 bg-slate-50">${renderToStaticMarkup(/* @__PURE__ */ jsx(OwnerLoginFlow, {
		user: {
			uid: "preview",
			email: "ecommerceunickdigital@gmail.com"
		},
		onPass: noop,
		onClose: noop,
		onGoogle: noop,
		googleBusy: false,
		googleError: "",
		initialStep: step,
		seed
	}))}</div></div>`;
}
function render() {
	return `<style>.fixed.inset-0{position:relative!important;inset:auto!important;height:auto!important;background:transparent!important;backdrop-filter:none!important;padding:0!important}</style><div class="bg-slate-100 p-4 font-sans">${banner}
  ${block("1. User ID + password (ya Google)", "login", {
		email: "ecommerceunickdigital@gmail.com",
		password: "app-password"
	})}
  ${block("2. Gmail OTP - 6 digit code", "otp", { code: "428913" })}
  ${block("3. 4-digit PIN set (agli baar ke liye)", "pin", { pin: "4821" })}
  ${block("4. Agli baar: PIN se seedha unlock", "unlock", { pin: "4821" })}
 </div>`;
}
//#endregion
export { render };
