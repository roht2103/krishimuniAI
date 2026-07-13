import { VisionCamera, PermissionStatus } from 'react-native-vision-camera';

export class CameraService {
  /**
   * Request camera permission from the user
   */
  static async requestPermission(): Promise<PermissionStatus> {
    const status = await VisionCamera.requestCameraPermission();
    return status ? 'authorized' : 'denied';
  }

  /**
   * Get the current camera permission status
   */
  static getPermissionStatus(): PermissionStatus {
    return VisionCamera.cameraPermissionStatus;
  }

  static startCamera() {
    console.log('Camera started');
  }

  static stopCamera() {
    console.log('Camera stopped');
  }

  /**
   * Capture a photo from the given photo output
   */
  static async capturePhoto(photoOutput: any, flashEnabled: boolean): Promise<string | null> {
    if (!photoOutput) return null;
    
    try {
      const photo = await photoOutput.takePhoto({
        flash: flashEnabled ? 'on' : 'off',
      });
      return photo.path;
    } catch (error) {
      console.error('Error capturing photo:', error);
      return null;
    }
  }

  static toggleFlash(currentFlashState: boolean): boolean {
    return !currentFlashState;
  }
}
