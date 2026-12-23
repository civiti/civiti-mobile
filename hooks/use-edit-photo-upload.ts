import { Localization } from '@/constants/localization';
import { useAuth } from '@/store/auth-context';
import {
  compressImage,
  deleteFromStorage,
  MAX_FILE_SIZE,
  uploadToStorage,
} from '@/utils/photo-upload';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';


/**
 * Photo upload for the edit screen. A new report keeps its photos on the phone
 * instead, see `store/issue-draft-context.tsx`.
 */
export function useEditPhotoUpload(
  photoUrls: string[],
  setPhotoUrls: React.Dispatch<React.SetStateAction<string[]>>,
) {
  const { user } = useAuth();
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Photos uploaded here that were never part of a save. Only these may be
  // deleted: any other photo can belong to the published issue, or to the
  // approved version an administrator compares the edit with.
  const unsentUrls = useRef(new Set<string>());
  const isMounted = useRef(false);

  useEffect(() => {
    const unsent = unsentUrls.current;
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      unsent.forEach(deleteFromStorage);
      unsent.clear();
    };
  }, []);

  /** Call when a save starts: even a save that seems to fail can reach the server. */
  const markPhotosSent = useCallback(() => unsentUrls.current.clear(), []);

  const remainingSlots = MAX_ISSUE_PHOTOS - photoUrls.length;

  const clearError = useCallback(() => setError(null), []);

  const processAndUpload = useCallback(
    async (assets: ImagePicker.ImagePickerAsset[]) => {
      if (!user) {
        setError(Localization.errors.noPermission);
        return;
      }
      setError(null);
      setIsUploading(true);
      const newUrls: string[] = [];
      let hadError = false;
      try {
        for (const asset of assets) {
          let compressed: string | undefined;
          try {
            if (asset.fileSize && asset.fileSize > MAX_FILE_SIZE) {
              throw new Error('File exceeds 10MB limit');
            }

            compressed = await compressImage(asset.uri, asset.width, asset.fileSize ?? undefined);
            const publicUrl = await uploadToStorage(compressed, user.id);
            if (isMounted.current) {
              unsentUrls.current.add(publicUrl);
              newUrls.push(publicUrl);
            } else {
              deleteFromStorage(publicUrl);
            }
          } catch (err) {
            console.warn('[edit-photo-upload] Upload failed for asset:', err);
            hadError = true;
          } finally {
            if (compressed) {
              FileSystem.deleteAsync(compressed, { idempotent: true }).catch(() => {});
            }
          }
        }
        if (newUrls.length > 0) {
          setPhotoUrls((prev) => [...prev, ...newUrls]);
        }
        if (hadError) {
          setError(Localization.myIssues.uploadFailed);
        }
      } finally {
        setIsUploading(false);
      }
    },
    [setPhotoUrls, user],
  );

  const pickFromCamera = useCallback(async () => {
    try {
      if (remainingSlots <= 0) return;

      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError(Localization.myIssues.permissionDenied);
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsEditing: false,
      });

      if (result.canceled || result.assets.length === 0) return;
      await processAndUpload(result.assets.slice(0, remainingSlots));
    } catch (err) {
      console.warn('[edit-photo-upload] Camera picker failed:', err);
      setError(Localization.myIssues.uploadFailed);
    }
  }, [remainingSlots, processAndUpload]);

  const pickFromGallery = useCallback(async () => {
    try {
      if (remainingSlots <= 0) return;

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(Localization.myIssues.permissionDenied);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsMultipleSelection: true,
        selectionLimit: remainingSlots,
      });

      if (result.canceled || result.assets.length === 0) return;
      await processAndUpload(result.assets.slice(0, remainingSlots));
    } catch (err) {
      console.warn('[edit-photo-upload] Gallery picker failed:', err);
      setError(Localization.myIssues.uploadFailed);
    }
  }, [remainingSlots, processAndUpload]);

  const removePhoto = useCallback(
    (url: string) => {
      setPhotoUrls((prev) => prev.filter((u) => u !== url));
      if (unsentUrls.current.delete(url)) deleteFromStorage(url);
    },
    [setPhotoUrls],
  );

  return {
    isUploading,
    error,
    clearError,
    pickFromCamera,
    pickFromGallery,
    removePhoto,
    markPhotosSent,
    remainingSlots,
  };
}
