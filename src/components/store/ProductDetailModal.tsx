import React from 'react';
import { Product } from '../../types';
import { ProductPage } from './ProductPage';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onQuickCheckout: (product: Product, quantity: number, isWholesale: boolean) => void;
}

/**
 * Opens the full product page for the selected product. The layout lives in
 * ProductPage; this wrapper only provides the full-screen shell and the
 * back-to-catalog control, so the store keeps its existing open/close wiring.
 */
export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({ product, onClose, onQuickCheckout }) => {
  if (!product) return null;

  return (
    <div className="pdp-shell" role="dialog" aria-modal="true" aria-label={product.name}>
      <div className="pdp-shell-bar">
        <button type="button" className="pdp-back" onClick={onClose}>
          <span aria-hidden="true">←</span> Back to catalog
        </button>
      </div>
      <ProductPage
        product={product}
        onBuyNow={(p, qty) => onQuickCheckout(p, qty, false)}
        onClose={onClose}
      />
    </div>
  );
};
