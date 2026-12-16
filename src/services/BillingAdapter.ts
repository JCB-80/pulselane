import {withDeadline} from '../platform/limits.ts';
import type { IapProductSpec } from '../config/gameConfig';
import { locIap, pick } from '../i18n/i18n';

export interface PurchaseResult {
  ok: boolean;
  transactionId?: string;
  message: string;
}

export interface RewardAdResult {
  ok: boolean;
  skippedByVip?: boolean;
  message: string;
}

interface NativeBillingBridge {
  hasLiveProduct?: (sku: string) => boolean;
  launchPlayPurchase?: (sku: string) => boolean;
  purchase?: (sku: string) => Promise<boolean> | boolean;
}

interface NativeAdBridge {
  showRewarded?: (placement: string) => Promise<boolean> | boolean;
  setBannerVisible?: (visible: boolean) => void;
}

declare global {
  interface Window {
    AndroidBilling?: NativeBillingBridge;
    AndroidAds?: NativeAdBridge;
  }
}

/**
 * Hybrid Billing & Rewarded-Ad Adapter:
 * - Uses native Android BillingClient v8 / AdMob bridge when packaged in Android WebView
 * - Never simulates a completed transaction on the web
 */
export class BillingAdapter {
  async purchaseProduct(product: IapProductSpec): Promise<PurchaseResult> {
    // 1. Real Google Play BillingClient v8 bridge (inside Android APK/AAB)
    if (window.AndroidBilling) {
      if (window.AndroidBilling.hasLiveProduct?.(product.sku) && window.AndroidBilling.launchPlayPurchase) {
        try {
          const started = window.AndroidBilling.launchPlayPurchase(product.sku);
          if (started) {
            const ok = await new Promise<boolean>((resolve) => {
              const timeout = window.setTimeout(() => {
                window.removeEventListener('pulse-billing-result', onResult as EventListener);
                resolve(false);
              }, 60000);
              const onResult = (ev: CustomEvent<{ sku: string; ok: boolean }>) => {
                if (ev.detail?.sku === product.sku) {
                  window.clearTimeout(timeout);
                  window.removeEventListener('pulse-billing-result', onResult as EventListener);
                  resolve(!!ev.detail.ok);
                }
              };
              window.addEventListener('pulse-billing-result', onResult as EventListener);
            });
            const lp = locIap(product.sku, product.title, product.desc, product.badge);
            return ok
              ? { ok: true, transactionId: `GP_${Date.now()}`, message: pick(`${lp.title} · 결제 완료`, `${lp.title} purchased`, `${lp.title}を購入しました`) }
              : { ok: false, message: pick('결제가 취소되었습니다.', 'Purchase cancelled.', '決済がキャンセルされました。') };
          }
        } catch {
          return { ok: false, message: pick('Google Play 결제 연동 중 오류가 발생했습니다.', 'Google Play Billing error.', 'Google Play決済エラーが発生しました。') };
        }
      }
      return {
        ok: false,
        message: pick(
          'Google Play 스토어 상품 정보를 불러오는 중입니다. Play 스토어 설치 버전 및 네트워크 연결을 확인해 주세요.',
          'Loading Google Play Store products. Please check your connection and Play Store install.',
          'Google Playストアの商品情報を読み込み中です。接続環境をご確認ください。'
        ),
      };
    }

    return {ok:false,message:pick('Google Play에서만 결제할 수 있습니다.','Available in the Google Play app.','Google Play 版でのみ購入できます。')};
  }

  async showRewardedAd(placement: 'FREE_GEMS' | 'REVIVE', isVip: boolean): Promise<RewardAdResult> {
    if (isVip) {
      return { ok: true, skippedByVip: true, message: pick('VIP · 광고 없이 보상 지급','VIP reward granted','VIP報酬を獲得') };
    }

    if (window.AndroidAds?.showRewarded) {
      try {
        const ok = await withDeadline(Promise.resolve(window.AndroidAds.showRewarded(placement)),90000);
        return ok
          ? { ok: true, message: pick('광고 시청 완료','Ad finished','広告の視聴完了') }
          : { ok: false, message: pick('광고 시청 미완료','Ad not finished','広告の視聴未完了') };
      } catch {
        return { ok: false, message: pick('광고를 불러오지 못했어요.','Ad unavailable.','広告を読み込めません。') };
      }
    }

    return {ok:false,message:pick('지금 볼 수 있는 광고가 없어요.','No ads available.','視聴できる広告はありません。')};
  }
}
