import { createContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { jsx, jsxs } from "react/jsx-runtime";
import { doc, getDocFromServer, initializeFirestore } from "firebase/firestore";
import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth } from "firebase/auth";
import { getAnalytics } from "firebase/analytics";
//#region src/lib/productListing.ts
var LISTING_CATEGORIES = [
	"kitchen",
	"sports",
	"wholesale",
	"industrial"
];
//#endregion
//#region src/lib/productEdit.ts
function canEditListing(p) {
	return !(p.hidden || p.gatewayVerification || p.browseOnly) && p.supplier !== "rajkot" && p.stockManaged !== false;
}
function editInputFor(p) {
	return {
		name: p.name,
		description: p.description || "",
		price: String(p.price),
		mrp: p.originalPrice ? String(p.originalPrice) : "",
		wholesalePrice: String(p.wholesalePrice ?? p.price),
		stock: String(p.stock),
		category: p.category,
		hsn: p.hsn,
		gstRate: String(p.gstRate),
		listingStatus: p.listingStatus === "draft" ? "draft" : "active",
		photos: Array.isArray(p.photos) ? [...p.photos] : []
	};
}
//#endregion
//#region src/components/admin/ProductListPanel.tsx
var CATEGORY_LABELS = {
	kitchen: "Kitchen",
	sports: "Sports",
	wholesale: "Wholesale",
	industrial: "Industrial"
};
var PAGE_SIZES = [
	25,
	50,
	100
];
var input$1 = "w-full rounded-lg border border-slate-300 bg-white p-3 text-base";
function listingState(p) {
	return p.hidden ? "archived" : p.listingStatus === "draft" ? "draft" : "active";
}
function badge(state) {
	return state === "draft" ? "bg-amber-100 text-amber-800" : state === "archived" ? "bg-slate-200 text-slate-700" : "bg-emerald-100 text-emerald-800";
}
function ProductListPanel({ rows, total, counts, supplierCounts, filters, onChange, page, pageCount, start, end, onPage, onEdit, onToggle, onDelete, disabled, loaded, onCsv, onPdf, onXlsx }) {
	const set = (patch) => onChange(patch);
	return /* @__PURE__ */ jsxs("div", {
		className: "bg-white rounded-xl border p-4 sm:p-5 space-y-4",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "grid sm:grid-cols-2 lg:grid-cols-4 gap-3",
				children: [
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Search (name, SKU, HSN)", /* @__PURE__ */ jsx("input", {
							className: input$1,
							"aria-label": "Search products",
							value: filters.query,
							onChange: (e) => set({ query: e.target.value }),
							placeholder: "Search..."
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Category", /* @__PURE__ */ jsxs("select", {
							className: input$1,
							value: filters.category,
							onChange: (e) => set({ category: e.target.value }),
							children: [/* @__PURE__ */ jsx("option", {
								value: "all",
								children: "All categories"
							}), LISTING_CATEGORIES.map((c) => /* @__PURE__ */ jsx("option", {
								value: c,
								children: CATEGORY_LABELS[c]
							}, c))]
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Status", /* @__PURE__ */ jsxs("select", {
							className: input$1,
							value: filters.status,
							onChange: (e) => set({ status: e.target.value }),
							children: [
								/* @__PURE__ */ jsxs("option", {
									value: "all",
									children: [
										"All (",
										counts.all,
										")"
									]
								}),
								/* @__PURE__ */ jsxs("option", {
									value: "active",
									children: [
										"Active (",
										counts.active,
										")"
									]
								}),
								/* @__PURE__ */ jsxs("option", {
									value: "draft",
									children: [
										"Draft (",
										counts.draft,
										")"
									]
								}),
								/* @__PURE__ */ jsxs("option", {
									value: "archived",
									children: [
										"Archived (",
										counts.archived,
										")"
									]
								})
							]
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Stock", /* @__PURE__ */ jsxs("select", {
							className: input$1,
							value: filters.stock,
							onChange: (e) => set({ stock: e.target.value }),
							children: [
								/* @__PURE__ */ jsx("option", {
									value: "all",
									children: "Any stock"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "in",
									children: "In stock"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "low",
									children: "Low stock"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "out",
									children: "Out of stock"
								})
							]
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Supplier", /* @__PURE__ */ jsxs("select", {
							className: input$1,
							value: filters.supplier,
							onChange: (e) => set({ supplier: e.target.value }),
							children: [
								/* @__PURE__ */ jsxs("option", {
									value: "own",
									children: [
										"My own listings (",
										supplierCounts.own,
										")"
									]
								}),
								/* @__PURE__ */ jsxs("option", {
									value: "rajkot",
									children: [
										"Rajkot supplier (",
										supplierCounts.rajkot,
										")"
									]
								}),
								/* @__PURE__ */ jsxs("option", {
									value: "all",
									children: [
										"All products (",
										counts.all,
										")"
									]
								})
							]
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Sort by", /* @__PURE__ */ jsxs("select", {
							className: input$1,
							value: filters.sortBy,
							onChange: (e) => set({ sortBy: e.target.value }),
							children: [
								/* @__PURE__ */ jsx("option", {
									value: "name",
									children: "Name A-Z"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "price-asc",
									children: "Price low to high"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "price-desc",
									children: "Price high to low"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "stock-asc",
									children: "Stock low to high"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "stock-desc",
									children: "Stock high to low"
								}),
								/* @__PURE__ */ jsx("option", {
									value: "updated",
									children: "Recently updated"
								})
							]
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Rows per page", /* @__PURE__ */ jsx("select", {
							className: input$1,
							value: filters.pageSize,
							onChange: (e) => set({ pageSize: Number(e.target.value) }),
							children: PAGE_SIZES.map((n) => /* @__PURE__ */ jsx("option", {
								value: n,
								children: n
							}, n))
						})]
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "flex flex-wrap items-end gap-2 sm:col-span-2",
						children: [
							/* @__PURE__ */ jsxs("button", {
								disabled,
								className: "border rounded-lg px-3 py-2",
								onClick: onCsv,
								children: [
									"Export CSV (",
									total,
									")"
								]
							}),
							/* @__PURE__ */ jsx("button", {
								disabled,
								className: "border rounded-lg px-3 py-2",
								onClick: onPdf,
								children: "Export PDF"
							}),
							/* @__PURE__ */ jsx("button", {
								disabled,
								className: "border rounded-lg px-3 py-2",
								onClick: onXlsx,
								children: "Export XLSX"
							})
						]
					})
				]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "text-sm text-slate-600",
				children: loaded ? `${total} products match · showing ${start}-${end} · Active ${counts.active}, Draft ${counts.draft}, Archived ${counts.archived}` : "Waiting for server data."
			}),
			!loaded ? /* @__PURE__ */ jsx("p", { children: "Waiting for server data. Edit and Delete are unavailable." }) : !rows.length ? /* @__PURE__ */ jsx("p", {
				className: "p-4 bg-slate-50 rounded-lg",
				children: "Is filter par koi product nahi mila."
			}) : /* @__PURE__ */ jsx("div", {
				className: "space-y-3",
				children: rows.map((p) => {
					const state = listingState(p), editable = canEditListing(p) && state !== "archived";
					return /* @__PURE__ */ jsxs("article", {
						className: "border rounded-xl p-3 flex flex-wrap sm:flex-nowrap gap-3 items-center min-w-0",
						children: [
							p.imageUrl ? /* @__PURE__ */ jsx("img", {
								src: p.imageUrl,
								alt: "",
								className: "w-16 h-16 object-contain shrink-0 border rounded-lg bg-white"
							}) : /* @__PURE__ */ jsx("div", {
								className: "w-16 h-16 shrink-0 border rounded-lg grid place-items-center text-[10px] text-slate-400",
								children: "No photo"
							}),
							/* @__PURE__ */ jsxs("div", {
								className: "min-w-0 flex-1",
								children: [
									/* @__PURE__ */ jsx("p", {
										className: "font-semibold break-words",
										children: p.name
									}),
									/* @__PURE__ */ jsxs("p", {
										className: "text-xs text-slate-500 break-all",
										children: [
											"SKU ",
											p.sku,
											" · ",
											CATEGORY_LABELS[p.category] || p.category,
											" · HSN ",
											p.hsn,
											" · GST ",
											p.gstRate,
											"%"
										]
									}),
									/* @__PURE__ */ jsxs("p", {
										className: "text-sm",
										children: [
											"Rs",
											p.price,
											(p.originalPrice || 0) > p.price && /* @__PURE__ */ jsxs("span", {
												className: "text-xs text-slate-400 line-through ml-2",
												children: ["MRP Rs", p.originalPrice]
											}),
											" · Stock ",
											p.stock,
											p.listingType === "b2b" ? " · B2B" : ""
										]
									})
								]
							}),
							/* @__PURE__ */ jsxs("div", {
								className: "flex flex-wrap items-center gap-2 shrink-0",
								children: [
									canEditListing(p) ? /* @__PURE__ */ jsx("span", {
										className: badge(state) + " text-xs px-2 py-1 rounded-full font-semibold capitalize",
										children: state
									}) : /* @__PURE__ */ jsx("span", {
										className: "bg-slate-100 text-slate-600 text-xs px-2 py-1 rounded-full font-semibold",
										children: "Supplier"
									}),
									/* @__PURE__ */ jsx("button", {
										disabled: disabled || !editable,
										onClick: () => onEdit(p),
										className: "border px-3 py-2 rounded-lg",
										children: "Edit"
									}),
									/* @__PURE__ */ jsx("button", {
										disabled: disabled || !editable,
										onClick: () => onToggle(p),
										className: "border px-3 py-2 rounded-lg",
										children: state === "draft" ? "Make Active" : "Make Draft"
									}),
									/* @__PURE__ */ jsx("button", {
										disabled: disabled || !editable,
										onClick: () => onDelete(p),
										className: "text-red-700 border border-red-200 px-3 py-2 rounded-lg disabled:opacity-40",
										children: "Delete"
									})
								]
							})
						]
					}, p.id);
				})
			}),
			loaded && total > filters.pageSize && /* @__PURE__ */ jsxs("div", {
				className: "flex items-center justify-between gap-2 flex-wrap",
				children: [
					/* @__PURE__ */ jsx("button", {
						disabled: page <= 1,
						onClick: () => onPage(page - 1),
						className: "border px-3 py-2 rounded-lg disabled:opacity-40",
						children: "← Previous"
					}),
					/* @__PURE__ */ jsxs("p", {
						className: "text-sm",
						children: [
							"Page ",
							page,
							" of ",
							pageCount
						]
					}),
					/* @__PURE__ */ jsx("button", {
						disabled: page >= pageCount,
						onClick: () => onPage(page + 1),
						className: "border px-3 py-2 rounded-lg disabled:opacity-40",
						children: "Next →"
					})
				]
			})
		]
	});
}
createContext(() => () => {});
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
var app = initializeApp(firebase_applet_config_default);
var db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, firebase_applet_config_default.firestoreDatabaseId);
getAuth(app);
new GoogleAuthProvider();
try {
	if (typeof window !== "undefined" && firebase_applet_config_default.measurementId) getAnalytics(app);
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
//#region src/components/admin/ProductEditDialog.tsx
var EDIT_LABELS = {
	kitchen: "Kitchen",
	sports: "Sports",
	wholesale: "Wholesale",
	industrial: "Industrial"
};
var input = "block w-full border border-slate-300 rounded p-2 text-base bg-white";
function ProductEditForm({ product, form, set, photos, onAddPhotos, onMove, onRemove, busy, attempted, error, photoNote, dirty, onSave, onBack, inline }) {
	return /* @__PURE__ */ jsxs("form", {
		role: "dialog",
		"aria-label": "Edit product",
		className: (inline ? "" : "max-h-[92vh] overflow-auto ") + "bg-white max-w-2xl w-full rounded-xl p-5 space-y-3 text-slate-800",
		onSubmit: (e) => {
			e.preventDefault();
			onSave();
		},
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex items-start justify-between gap-3",
				children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("h3", {
					className: "text-xl font-bold",
					children: "Edit product"
				}), /* @__PURE__ */ jsxs("p", {
					className: "text-xs text-slate-500 break-all",
					children: [
						"SKU ",
						product.sku,
						" · ",
						product.id
					]
				})] }), /* @__PURE__ */ jsx("span", {
					className: (form.listingStatus === "draft" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800") + " text-xs px-2 py-1 rounded-full font-semibold",
					children: form.listingStatus === "draft" ? "Draft - store par nahi" : "Active - store par live"
				})]
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "text-sm bg-slate-50 p-3 rounded-lg",
				children: [
					"Saving writes to Firestore ",
					/* @__PURE__ */ jsx("code", { children: "products" }),
					" and goes live on udecs.store immediately (Draft stays hidden). Supplier, order history and stock register stay untouched; every save is audited."
				]
			}),
			/* @__PURE__ */ jsxs("label", {
				className: "block text-sm",
				children: ["Product name", /* @__PURE__ */ jsx("input", {
					className: input,
					disabled: busy || attempted,
					value: form.name,
					maxLength: 200,
					onChange: (e) => set("name", e.target.value)
				})]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "grid sm:grid-cols-3 gap-3",
				children: [
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Selling price (Rs)", /* @__PURE__ */ jsx("input", {
							className: input,
							disabled: busy || attempted,
							inputMode: "decimal",
							value: form.price,
							onChange: (e) => set("price", e.target.value)
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["MRP (Rs, optional)", /* @__PURE__ */ jsx("input", {
							className: input,
							disabled: busy || attempted,
							inputMode: "decimal",
							value: form.mrp,
							placeholder: "0",
							onChange: (e) => set("mrp", e.target.value)
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Wholesale price (Rs)", /* @__PURE__ */ jsx("input", {
							className: input,
							disabled: busy || attempted,
							inputMode: "decimal",
							value: form.wholesalePrice,
							onChange: (e) => set("wholesalePrice", e.target.value)
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Stock (pieces)", /* @__PURE__ */ jsx("input", {
							className: input,
							disabled: busy || attempted,
							inputMode: "numeric",
							value: form.stock,
							onChange: (e) => set("stock", e.target.value)
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Category", /* @__PURE__ */ jsx("select", {
							className: input,
							disabled: busy || attempted,
							value: form.category,
							onChange: (e) => set("category", e.target.value),
							children: LISTING_CATEGORIES.map((c) => /* @__PURE__ */ jsx("option", {
								value: c,
								children: EDIT_LABELS[c]
							}, c))
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["GST rate", /* @__PURE__ */ jsx("select", {
							className: input,
							disabled: busy || attempted,
							value: form.gstRate,
							onChange: (e) => set("gstRate", e.target.value),
							children: [
								5,
								12,
								18,
								28
							].map((v) => /* @__PURE__ */ jsxs("option", {
								value: v,
								children: [v, "% extra"]
							}, v))
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm sm:col-span-2",
						children: ["HSN from invoice", /* @__PURE__ */ jsx("input", {
							className: input,
							disabled: busy || attempted,
							inputMode: "numeric",
							value: form.hsn,
							onChange: (e) => set("hsn", e.target.value)
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block text-sm",
						children: ["Store status", /* @__PURE__ */ jsxs("select", {
							className: input,
							disabled: busy || attempted,
							value: form.listingStatus,
							onChange: (e) => set("listingStatus", e.target.value),
							children: [/* @__PURE__ */ jsx("option", {
								value: "active",
								children: "Active (live on store)"
							}), /* @__PURE__ */ jsx("option", {
								value: "draft",
								children: "Draft (hidden from store)"
							})]
						})]
					})
				]
			}),
			/* @__PURE__ */ jsxs("label", {
				className: "block text-sm",
				children: ["Description", /* @__PURE__ */ jsx("textarea", {
					className: input,
					rows: 3,
					maxLength: 4e3,
					disabled: busy || attempted,
					value: form.description,
					onChange: (e) => set("description", e.target.value)
				})]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "space-y-2",
				children: [
					/* @__PURE__ */ jsxs("p", {
						className: "text-sm font-semibold",
						children: [
							"Photos (",
							photos.length,
							"/",
							6,
							") · first is the cover"
						]
					}),
					/* @__PURE__ */ jsx("div", {
						className: "flex flex-wrap gap-2",
						children: photos.map((src, i) => /* @__PURE__ */ jsxs("div", {
							className: "border rounded-lg p-1 w-28",
							children: [/* @__PURE__ */ jsx("img", {
								src,
								alt: "Photo " + (i + 1),
								className: "w-full h-20 object-contain"
							}), /* @__PURE__ */ jsxs("div", {
								className: "flex justify-between text-xs mt-1",
								children: [
									/* @__PURE__ */ jsx("button", {
										type: "button",
										disabled: busy || attempted || i === 0,
										onClick: () => onMove(i, i - 1),
										className: "px-1 disabled:opacity-30",
										"aria-label": "Move photo up",
										children: "↑"
									}),
									/* @__PURE__ */ jsx("span", { children: i === 0 ? "cover" : i + 1 }),
									/* @__PURE__ */ jsx("button", {
										type: "button",
										disabled: busy || attempted || i === photos.length - 1,
										onClick: () => onMove(i, i + 1),
										className: "px-1 disabled:opacity-30",
										"aria-label": "Move photo down",
										children: "↓"
									}),
									/* @__PURE__ */ jsx("button", {
										type: "button",
										disabled: busy || attempted,
										onClick: () => onRemove(i),
										className: "px-1 text-red-700",
										"aria-label": "Remove photo",
										children: "✕"
									})
								]
							})]
						}, i))
					}),
					/* @__PURE__ */ jsx("input", {
						className: input,
						type: "file",
						accept: "image/jpeg,image/png,image/webp",
						multiple: true,
						disabled: busy || attempted || photos.length >= 6,
						onChange: onAddPhotos
					}),
					photoNote && /* @__PURE__ */ jsx("p", {
						className: "text-xs text-slate-600",
						children: photoNote
					})
				]
			}),
			error && /* @__PURE__ */ jsx("p", {
				role: "alert",
				className: "text-red-700 text-sm break-words",
				children: error
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "flex flex-wrap gap-2 pt-1",
				children: [
					/* @__PURE__ */ jsx("button", {
						disabled: busy || attempted || !dirty,
						className: "bg-[#183758] text-white px-4 py-3 rounded-lg disabled:opacity-50",
						children: busy ? "Saving..." : "Save to store"
					}),
					/* @__PURE__ */ jsx("button", {
						type: "button",
						disabled: busy,
						onClick: onBack,
						className: "border px-4 py-3 rounded-lg",
						children: "← Back"
					}),
					!dirty && /* @__PURE__ */ jsx("span", {
						className: "text-xs text-slate-500 self-center",
						children: "No changes yet."
					})
				]
			})
		]
	});
}
//#endregion
//#region preview/entry.tsx
function photo(label, bg) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="${bg}"/><circle cx="100" cy="80" r="45" fill="#ffffff" opacity="0.85"/><rect x="55" y="140" width="90" height="14" rx="7" fill="#ffffff" opacity="0.85"/><text x="100" y="190" font-family="Arial" font-size="14" fill="#ffffff" text-anchor="middle">${label}</text></svg>`;
	return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
function p(o) {
	return {
		id: "OWNER_" + o.sku.toLowerCase().padEnd(32, "0"),
		nameBn: o.name,
		nameHi: o.name,
		description: "Demo description",
		descriptionBn: "",
		category: "kitchen",
		hsn: "73239390",
		gstRate: 18,
		wholesalePrice: o.price,
		minWholesaleQty: 1,
		minStockAlert: 5,
		rating: 0,
		reviewsCount: 0,
		imageIcon: "i-box",
		imageUrl: photo(o.sku, "#183758"),
		photos: [],
		listingStatus: "active",
		...o
	};
}
var items = [
	p({
		name: "Jarview Face Ice Roller",
		sku: "JRV-ICE-01",
		price: 63,
		stock: 42,
		category: "kitchen",
		originalPrice: 99,
		listingStatus: "active"
	}),
	p({
		name: "Stainless Steel Masala Box 7 Compartment",
		sku: "KIT-MSB-07",
		price: 349,
		stock: 8,
		category: "kitchen",
		originalPrice: 499,
		listingStatus: "active"
	}),
	p({
		name: "UDECS Cotton Kitchen Apron",
		sku: "KIT-APR-02",
		price: 189,
		stock: 0,
		category: "kitchen",
		listingStatus: "active"
	}),
	p({
		name: "Yoga Mat 6mm Anti-Slip",
		sku: "SPT-YGM-06",
		price: 449,
		stock: 120,
		category: "sports",
		originalPrice: 699,
		listingStatus: "active"
	}),
	p({
		name: "Resistance Band Set (5 pcs)",
		sku: "SPT-RBS-05",
		price: 299,
		stock: 3,
		category: "sports",
		listingStatus: "draft"
	}),
	p({
		name: "Steel Water Bottle 1L (Bulk)",
		sku: "WHL-BTL-1L",
		price: 145,
		stock: 600,
		category: "wholesale",
		listingType: "b2b",
		listingStatus: "active"
	}),
	p({
		name: "Cotton Hand Gloves (12 pair pack)",
		sku: "WHL-GLV-12",
		price: 210,
		stock: 250,
		category: "wholesale",
		listingType: "b2b",
		listingStatus: "draft"
	}),
	p({
		name: "Industrial Safety Helmet ISI",
		sku: "IND-HLM-ISI",
		price: 275,
		stock: 64,
		category: "industrial",
		listingStatus: "active"
	}),
	p({
		name: "Heavy Duty Tool Kit 40 pcs",
		sku: "IND-TKT-40",
		price: 1299,
		stock: 12,
		category: "industrial",
		originalPrice: 1599,
		listingStatus: "active"
	}),
	p({
		name: "Old Stock - Plastic Hanger Set",
		sku: "KIT-HNG-OLD",
		price: 99,
		stock: 5,
		category: "kitchen",
		hidden: true,
		listingStatus: "active"
	})
];
var counts = {
	all: items.length,
	active: items.filter((x) => !x.hidden && x.listingStatus !== "draft").length,
	draft: items.filter((x) => x.listingStatus === "draft" && !x.hidden).length,
	archived: items.filter((x) => x.hidden).length
};
var filters = {
	query: "",
	category: "all",
	status: "all",
	stock: "all",
	supplier: "own",
	sortBy: "name",
	pageSize: 25
};
var noop = () => {};
var editProduct = items[1];
var editForm = editInputFor(editProduct);
function render() {
	const list = renderToStaticMarkup(/* @__PURE__ */ jsx(ProductListPanel, {
		rows: items,
		total: items.length,
		counts,
		supplierCounts: {
			own: items.length,
			rajkot: 920
		},
		filters,
		onChange: noop,
		page: 1,
		pageCount: 1,
		start: 1,
		end: items.length,
		onPage: noop,
		onEdit: noop,
		onToggle: noop,
		onDelete: noop,
		disabled: false,
		loaded: true,
		onCsv: noop,
		onPdf: noop,
		onXlsx: noop
	}));
	const draftOnly = renderToStaticMarkup(/* @__PURE__ */ jsx(ProductListPanel, {
		rows: items.filter((x) => x.listingStatus === "draft" && !x.hidden),
		total: counts.draft,
		counts,
		supplierCounts: {
			own: items.length,
			rajkot: 920
		},
		filters: {
			...filters,
			status: "draft",
			query: "",
			sortBy: "stock-asc"
		},
		onChange: noop,
		page: 1,
		pageCount: 1,
		start: 1,
		end: counts.draft,
		onPage: noop,
		onEdit: noop,
		onToggle: noop,
		onDelete: noop,
		disabled: false,
		loaded: true,
		onCsv: noop,
		onPdf: noop,
		onXlsx: noop
	}));
	const edit = renderToStaticMarkup(/* @__PURE__ */ jsx(ProductEditForm, {
		product: editProduct,
		form: {
			...editForm,
			photos: [
				photo("FRONT", "#183758"),
				photo("BACK", "#2f6f4f"),
				photo("SIDE", "#8a5a1f")
			]
		},
		set: noop,
		photos: [
			photo("FRONT", "#183758"),
			photo("BACK", "#2f6f4f"),
			photo("SIDE", "#8a5a1f")
		],
		onAddPhotos: noop,
		onMove: noop,
		onRemove: noop,
		busy: false,
		attempted: false,
		error: "",
		photoNote: "",
		dirty: true,
		inline: true
	}));
	return `<div class="bg-slate-100 p-4 font-sans"><div class="max-w-6xl mx-auto mb-4 p-3 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-sm"><b>PREVIEW</b> - naya product listing system ka design preview. Kuch bhi deploy nahi hua; live store aur live data waisa hi hai.</div>
  <div class="max-w-6xl mx-auto space-y-6">
   <div class="flex flex-wrap gap-2">${[
		["Product list", 1],
		["Add product", 0],
		["CSV import/export", 0]
	].map(([label, on]) => `<span class="${on ? "bg-[#183758] text-white" : "bg-white border"} px-4 py-2 rounded-lg font-semibold">${label}</span>`).join("")}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">1. Product list - search, filter, sort, pagination, Active/Draft</h2>${list}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">2. Filter chalu - sirf Draft products</h2>${draftOnly}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">3. Inline edit - price, MRP, stock, category, HSN, GST, description, photos, Active/Draft</h2>${edit}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">4. CSV bulk import - validate pehle, phir import</h2>
 <div class="bg-white rounded-xl border p-4 sm:p-5 space-y-4">
  <h3 class="text-xl font-bold">CSV import / export</h3>
  <p class="text-sm text-slate-600">Ek CSV se kai naye products ek saath. Existing SKU kabhi overwrite nahi hoga - woh row error dikhayega. Photo link ke bina row Draft me jaata hai (store par nahi dikhega) - photo add karke Active karein.</p>
  <div class="flex flex-wrap gap-2"><button class="border rounded-lg px-3 py-2" disabled>Download CSV template</button><button class="border rounded-lg px-3 py-2" disabled>Export all products CSV (199)</button></div>
  <label class="block text-sm font-semibold">Choose filled CSV<input class="w-full rounded-lg border border-slate-300 bg-white p-3 text-base" type="file" disabled></label>
  <p class="p-3 bg-slate-50 rounded-lg text-sm">File padha: 3 row valid, 2 row me error.</p>
  <div class="overflow-x-auto border rounded-lg"><table class="w-full text-sm"><thead class="bg-slate-50 text-left"><tr><th class="p-2">Line</th><th class="p-2">SKU</th><th class="p-2">Result</th></tr></thead><tbody>
   <tr class="border-t"><td class="p-2">2</td><td class="p-2">KIT-NEW-01</td><td class="p-2 text-emerald-700">Will go live as Active.</td></tr>
   <tr class="border-t"><td class="p-2">3</td><td class="p-2">KIT-NEW-02</td><td class="p-2 text-emerald-700">No photo link, so it imports as Draft.</td></tr>
   <tr class="border-t"><td class="p-2">4</td><td class="p-2">JRV-ICE-01</td><td class="p-2 text-red-700">SKU already exists in the live catalog. Existing products are never overwritten.</td></tr>
   <tr class="border-t"><td class="p-2">5</td><td class="p-2">KIT-NEW-05</td><td class="p-2 text-red-700">GST rate must be5, 12, 18 or28.</td></tr>
  </tbody></table></div>
  <button class="bg-emerald-700 text-white px-4 py-3 rounded-lg" disabled>Import 3 products</button>
 </div></div>
  </div></div>`;
}
//#endregion
export { render };
