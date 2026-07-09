#include "bindings/bindings.h"
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

// WKWebView blendet über der Tastatur eine Eingabehilfen-Leiste ein
// (↑ ↓ ✓) — die frisst ~44pt Chatfläche und ist für den Client nutzlos.
// Abschalten geht nur über die Runtime: die WKContent-View bekommt eine
// dynamische Subklasse, deren inputAccessoryView nil liefert.
static void removeInputAccessory(WKWebView *webView) {
  for (UIView *sub in webView.scrollView.subviews) {
    if (![NSStringFromClass([sub class]) hasPrefix:@"WKContent"]) continue;
    NSString *name =
        [NSStringFromClass([sub class]) stringByAppendingString:@"_NoAccessory"];
    Class newCls = NSClassFromString(name);
    if (!newCls) {
      newCls = objc_allocateClassPair([sub class], name.UTF8String, 0);
      IMP nilImp = imp_implementationWithBlock(^id(id _self) { return nil; });
      class_addMethod(newCls, @selector(inputAccessoryView), nilImp, "@@:");
      objc_registerClassPair(newCls);
    }
    object_setClass(sub, newCls);
  }
}

// iOS macht die WKWebView-Scrollview interaktiv, sobald die Tastatur
// eingeblendet ist (Keyboard-Inset) — damit ließ sich das ganze Chatfenster
// aus dem Bild ziehen. Das Layout übernimmt bei uns komplett das CSS
// (visualViewport → --vvh), also darf die native Scrollview nie scrollen.
static void disableWebViewScroll(UIView *view) {
  if ([view isKindOfClass:[WKWebView class]]) {
    WKWebView *wv = (WKWebView *)view;
    UIScrollView *sv = wv.scrollView;
    sv.scrollEnabled = NO;
    sv.bounces = NO;
    sv.alwaysBounceVertical = NO;
    sv.alwaysBounceHorizontal = NO;
    sv.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    removeInputAccessory(wv);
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
