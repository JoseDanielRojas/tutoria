import { ActionSheetIOS, Alert, Platform } from 'react-native';

import type { ConfirmDestructive } from './confirm.types';

export type { ConfirmDestructive, ConfirmRequest } from './confirm.types';

/**
 * The platform confirmation for a destructive action (M01 design, Ajustes): an action sheet on
 * iOS, a Material dialog on Android. Resolves `true` only when the guardian confirms.
 */
export const confirmDestructive: ConfirmDestructive = ({
  title,
  message,
  confirmLabel,
  cancelLabel,
}) =>
  new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: [confirmLabel, cancelLabel],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (index) => resolve(index === 0),
      );
      return;
    }
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
