#include "bindings/bindings.h"
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

// iOS macht die WKWebView-Scrollview interaktiv, sobald die Tastatur
// eingeblendet ist (Keyboard-Inset) — damit ließ sich das ganze Chatfenster
// aus dem Bild ziehen. Das Layout übernimmt bei uns komplett das CSS
// (visualViewport → --vvh), also darf die native Scrollview nie scrollen.
static void disableWebViewScroll(UIView *view) {
  if ([view isKindOfClass:[WKWebView class]]) {
    UIScrollView *sv = ((WKWebView *)view).scrollView;
    sv.scrollEnabled = NO;
    sv.bounces = NO;
    sv.alwaysBounceVertical = NO;
    sv.alwaysBounceHorizontal = NO;
    sv.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
  }
  for (UIView *sub in view.subviews) {
    disableWebViewScroll(sub);
  }
}

int main(int argc, char * argv[]) {
  [[NSNotificationCenter defaultCenter]
      addObserverForName:UIApplicationDidBecomeActiveNotification
                  object:nil
                   queue:[NSOperationQueue mainQueue]
              usingBlock:^(NSNotification *note) {
                for (UIWindow *window in UIApplication.sharedApplication.windows) {
                  disableWebViewScroll(window);
                }
              }];
  ffi::start_app();
  return 0;
}
