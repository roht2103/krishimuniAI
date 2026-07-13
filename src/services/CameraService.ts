import { VisionCamera, PermissionStatus } from 'react-native-vision-camera';
import { PermissionsAndroid, Platform } from 'react-native';
import RNFS from 'react-native-fs';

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
      const photoFile = await photoOutput.capturePhotoToFile({
        flashMode: flashEnabled ? 'on' : 'off',
      }, {});
      
      const fileName = `Krishigati_${Date.now()}.jpg`;
      const destPath = `${RNFS.PicturesDirectoryPath}/${fileName}`;
      
      await RNFS.copyFile(photoFile.filePath, destPath);
      
      return destPath;
    } catch (error) {
      console.error('Error capturing photo:', error);
      return null;
    }
  }

  static toggleFlash(currentFlashState: boolean): boolean {
    return !currentFlashState;
  }
}
